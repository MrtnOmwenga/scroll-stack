"""Generate creator profile pictures locally with SDXL-Turbo (RX 6600, ROCm).

Reads curriculum/personas.yaml (personas, reviewers, bite_hosts), uses each one's visuals.avatar description and
colour, and writes N candidates per creator to media/avatars/candidates/<id>-<n>.png. Pick one per creator with
scripts/avatars.py --pick id=n ... (copies to media/avatars/<id>.png, 512x512).
Run with: HSA_OVERRIDE_GFX_VERSION=10.3.0 tts/.venv-chatter/bin/python scripts/avatars.py [--only id,id] [--n 4]
"""
import os, sys, shutil, argparse
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("HF_HOME", os.path.join(ROOT, "tts/models/hf"))
import yaml

STYLE = ("mascot character avatar of {desc}, cute flat vector illustration, bold clean shapes, thick outlines, "
         "soft cel shading, centered head and shoulders, facing the viewer, plain solid {color} background, "
         "app icon, sticker style, high quality")

COLOR_NAMES = {}
def color_name(hex_):
    # describe the colour in words, SDXL ignores hex codes
    import colorsys
    h = hex_.lstrip("#"); r, g, b = (int(h[i:i+2], 16) / 255 for i in (0, 2, 4))
    hue, light, sat = colorsys.rgb_to_hls(r, g, b)
    names = ["red", "orange", "yellow", "lime green", "green", "mint green", "cyan", "sky blue", "blue", "indigo", "purple", "pink"]
    n = names[int(((hue * 360 + 15) % 360) / 30)]
    return ("pastel " if light > 0.7 else "bright " if sat > 0.6 else "") + n

def people():
    y = yaml.safe_load(open(os.path.join(ROOT, "curriculum/personas.yaml")))
    out = {}
    for group in ("personas", "reviewers", "bite_hosts"):
        for pid, p in (y.get(group) or {}).items():
            out[pid] = p["visuals"]
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--n", type=int, default=4)
    ap.add_argument("--pick", nargs="*")
    a = ap.parse_args()
    cand = os.path.join(ROOT, "media/avatars/candidates")
    if a.pick:
        for kv in a.pick:
            pid, n = kv.split("=")
            shutil.copy(os.path.join(cand, f"{pid}-{n}.png"), os.path.join(ROOT, f"media/avatars/{pid}.png"))
            print("picked", pid, n)
        return
    import torch
    import transformers.utils as tu  # diffusers 0.29 expects a constant newer transformers dropped
    if not hasattr(tu, 'FLAX_WEIGHTS_NAME'): tu.FLAX_WEIGHTS_NAME = 'flax_model.msgpack'
    # direct import: the auto pipeline pulls in modules that break against this venv's transformers
    from diffusers.pipelines.stable_diffusion_xl.pipeline_stable_diffusion_xl import StableDiffusionXLPipeline
    pipe = StableDiffusionXLPipeline.from_pretrained(os.path.join(ROOT, "tts/models/sdxl-turbo"), torch_dtype=torch.float16, variant="fp16")
    # the fp16 weights (~6.9 GB) nearly fill an 8 GB card: the text encoders visit the GPU only to read
    # the prompt, so the UNet and VAE have room for the image itself
    pipe.unet.to("cuda")
    # the VAE decode alone wants ~2 GB more than is left next to the UNet, so it runs on the CPU in fp32
    vae = pipe.vae.to("cpu", torch.float32)
    pipe.vae = None  # detached so the pipeline keeps running on the GPU
    encoders = [pipe.text_encoder, pipe.text_encoder_2]
    who = people()
    only = [x for x in a.only.split(",") if x]
    for pid, v in who.items():
        if only and pid not in only:
            continue
        prompt = STYLE.format(desc=v["avatar"], color=color_name(v["color"]))
        pipe.text_encoder, pipe.text_encoder_2 = (e.to("cuda") for e in encoders)
        with torch.no_grad():
            emb, _, pooled, _ = pipe.encode_prompt(prompt, device="cuda", num_images_per_prompt=1, do_classifier_free_guidance=False)
        for e in encoders:
            e.to("cpu")
        # with the encoders detached the pipeline runs on the UNet's device (it picks the first module it finds)
        pipe.text_encoder = pipe.text_encoder_2 = None
        torch.cuda.empty_cache()
        for i in range(a.n):
            g = torch.Generator("cuda").manual_seed(1000 + i)
            lat = pipe(prompt_embeds=emb, pooled_prompt_embeds=pooled, num_inference_steps=4, guidance_scale=0.0, width=512, height=512, generator=g, output_type="latent").images
            with torch.no_grad():
                px = vae.decode(lat.to("cpu", torch.float32) / vae.config.scaling_factor).sample
            img = pipe.image_processor.postprocess(px, output_type="pil")[0]
            img.save(os.path.join(cand, f"{pid}-{i}.png"))
        print("done", pid, flush=True)

if __name__ == "__main__":
    main()

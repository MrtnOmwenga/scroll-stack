#!/usr/bin/env python3
"""Validate concepts.yaml and generate CURRICULUM.md (an overview for review).

Checks: duplicate ids (within and across tracks), unknown prerequisites, cycles.
Depth = length of the longest prerequisite chain leading to a concept (0 = no prereqs).
"""
import sys
from collections import defaultdict
from pathlib import Path

import yaml

HERE = Path(__file__).parent


class DupCheckLoader(yaml.SafeLoader):
    pass


def _no_dup_mapping(loader, node, deep=False):
    keys = set()
    for key_node, _ in node.value:
        key = loader.construct_object(key_node, deep=deep)
        if key in keys:
            raise ValueError(f"duplicate key '{key}' at line {key_node.start_mark.line + 1}")
        keys.add(key)
    return loader.construct_mapping(node, deep)


DupCheckLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, _no_dup_mapping)


def load():
    data = yaml.load((HERE / "concepts.yaml").read_text(), Loader=DupCheckLoader)
    tracks = data["tracks"]
    concepts, errors = {}, []
    for track, items in data["concepts"].items():
        if track not in tracks:
            errors.append(f"unknown track '{track}'")
        for cid, c in items.items():
            if cid in concepts:
                errors.append(f"duplicate id '{cid}' in {track} and {concepts[cid]['track']}")
            concepts[cid] = {**c, "track": track, "pre": c.get("pre", []), "kind": c.get("kind", "concept")}
    for cid, c in concepts.items():
        for p in c["pre"]:
            if p not in concepts:
                errors.append(f"'{cid}' needs unknown prerequisite '{p}'")
    return tracks, concepts, errors


def depths(concepts):
    memo, visiting = {}, set()

    def d(cid, path):
        if cid in memo:
            return memo[cid]
        if cid in visiting:
            raise ValueError("cycle: " + " -> ".join(path + [cid]))
        visiting.add(cid)
        pres = [p for p in concepts[cid]["pre"] if p in concepts]
        memo[cid] = 0 if not pres else 1 + max(d(p, path + [cid]) for p in pres)
        visiting.discard(cid)
        return memo[cid]

    for cid in concepts:
        d(cid, [])
    return memo


def main():
    tracks, concepts, errors = load()
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    depth = depths(concepts)

    by_track = defaultdict(list)
    for cid, c in concepts.items():
        by_track[c["track"]].append(cid)
    cross = sum(1 for c in concepts.values() for p in c["pre"] if concepts[p]["track"] != c["track"])
    kinds = defaultdict(int)
    for c in concepts.values():
        kinds[c["kind"]] += 1

    out = ["# Curriculum overview", "",
           "Generated from `curriculum/concepts.yaml` by `curriculum/build.py`. Do not edit by hand.", "",
           f"**{len(concepts)} concepts** across {len(tracks)} tracks "
           f"({', '.join(f'{v} {k}' for k, v in sorted(kinds.items()))}); "
           f"{cross} prerequisite links cross between tracks; longest chain is {max(depth.values()) + 1} concepts.", "",
           "Level = how deep in the prerequisite chain a concept sits. Level 0 concepts can start on day one.", ""]
    out += ["| Track | Concepts | Starts on day one |", "|---|---|---|"]
    for t, meta in tracks.items():
        ids = by_track[t]
        starters = [concepts[i]["t"] for i in ids if depth[i] == 0]
        out.append(f"| {meta['name']} | {len(ids)} | {', '.join(starters) or '(none: needs other tracks)'} |")
    out.append("")

    for t, meta in tracks.items():
        out += [f"## {meta['name']}", "", f"Sources: {', '.join(meta['sources'])}", ""]
        levels = defaultdict(list)
        for cid in by_track[t]:
            levels[depth[cid]].append(cid)
        for lvl in sorted(levels):
            out.append(f"**Level {lvl}**")
            out.append("")
            for cid in levels[lvl]:
                c = concepts[cid]
                tag = "" if c["kind"] == "concept" else f" `{c['kind']}`"
                needs = ", ".join(
                    concepts[p]["t"] + ("" if concepts[p]["track"] == t else f" ({concepts[p]['track']})")
                    for p in c["pre"])
                out.append(f"- {c['t']}{tag}" + (f": needs {needs}" if needs else ""))
            out.append("")

    (HERE.parent / "CURRICULUM.md").write_text("\n".join(out))
    print(f"ok: {len(concepts)} concepts, {cross} cross-track links, max level {max(depth.values())}")
    for t in tracks:
        ids = by_track[t]
        print(f"  {t:9} {len(ids):3}  max level {max(depth[i] for i in ids)}")


if __name__ == "__main__":
    main()


def check_extras():
    """Validate placement.yaml and personas.yaml against the concept graph."""
    tracks, concepts, _ = load()
    errors = []
    qs = yaml.safe_load((HERE / "placement.yaml").read_text())["questions"]
    for i, q in enumerate(qs):
        if q["c"] not in concepts:
            errors.append(f"question {i}: unknown concept '{q['c']}'")
        if not (0 <= q["ok"] < len(q["a"])):
            errors.append(f"question {i}: ok index out of range")
    personas = yaml.safe_load((HERE / "personas.yaml").read_text())["personas"]
    owner = {}
    for pid, p in personas.items():
        for cid, c in concepts.items():
            prefixes = p["owns"].get("concepts", [])
            if any(cid.startswith(px) for px in prefixes):
                owner[cid] = pid  # prefix overrides beat track ownership
            elif c["track"] in p["owns"].get("tracks", []) and cid not in owner:
                owner[cid] = pid
    missing = [c for c in concepts if c not in owner]
    if missing:
        errors.append(f"concepts with no persona: {missing}")
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    per_track = defaultdict(int)
    for q in qs:
        per_track[concepts[q["c"]]["track"]] += 1
    per_persona = defaultdict(int)
    for cid in concepts:
        per_persona[owner[cid]] += 1
    print(f"placement: {len(qs)} questions over {len({q['c'] for q in qs})} concepts: "
          + ", ".join(f"{t} {n}" for t, n in per_track.items()))
    print("personas: " + ", ".join(f"{p} {n}" for p, n in per_persona.items()))


if __name__ == "__main__":
    check_extras()

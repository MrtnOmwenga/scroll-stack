export type Persona = { id: string; name: string; handle: string; color: string; style: string; avatar_url?: string | null };

export type VideoItem = {
  kind: "video";
  id: number;
  title: string;
  type: string;
  url: string;
  thumb?: string;
  duration_s: number;
  bytes?: number;
  concept: string;
  concept_id: string;
  track: string;
  persona: Persona;
  liked: boolean;
  saved: boolean;
  comments: number;
  revisit?: boolean;
  /** bookmarked to come back to properly; Study mode puts these first */
  later?: boolean;
  reviewing?: string | null; // a review video: the creator whose video it reviews
  pinned_question: string | null;
};

export type QuizItem = {
  kind: "quiz";
  id: number;
  question: string;
  choices: string[];
  concept: string;
  video_id: number;
};

export type FeedItem = VideoItem | QuizItem;

export type Comment = {
  id: number;
  parent_id: number | null;
  author: string;
  body: string;
  created_at: string;
  persona: { name: string; handle: string; color: string; avatar_url?: string | null } | null;
  answer_video?: AnswerVideo | null; // a reply that is a video (asked for with #video)
  image?: string | null; // my attached image, or a creator's drawing
  pending?: boolean;
  upload?: string; // the attached image as base64, kept until the server has it
};

export type AnswerVideo = { id: number; title: string; duration_s: number; thumb: string };

export type Notification = {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  video_id: number | null;
  comment_id: number | null;
  persona_id: string | null;   // a direct-message reply: opens that chat
  from_persona: string | null; // who it's from (for the avatar)
  created_at: string;
  read_at: string | null;
  color: string | null;
};

export type MessageAuthor = { id: string; name: string; handle: string; color: string; avatar_url: string | null };
export type Message = { id: number; author: string; body: string; created_at: string; concept?: string | null; answer_video?: AnswerVideo | null; pending?: boolean; persona?: MessageAuthor | null;
  /** an attached image, served from the PC (or a local file while it's still sending) */
  image?: string | null };

/** persona_id "room" is "Ask anyone", the group chat where the best-fitting creator answers. */
export type Conversation = { persona_id: string; author: string; body: string; created_at: string | null; name: string; handle: string; color: string | null; unread: number };

export type CreatorSummary = Persona & { tagline: string; videos: number; role: "creator" | "reviewer" | "bites" };

export type Profile = {
  id: string; name: string; handle: string; style: string; tagline: string; bio: string; color: string;
  avatar_url: string | null; signature: string | null; topics: string[];
  stats: { videos: number; watched: number; topics: number; messages: number };
  videos: (VideoItem & { watched: boolean })[];
};

export type HistoryItem = VideoItem & { last_watched: string; finished: boolean };

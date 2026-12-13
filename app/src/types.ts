export type Persona = { id: string; name: string; handle: string; color: string; style: string };

export type VideoItem = {
  kind: "video";
  id: number;
  title: string;
  type: string;
  url: string;
  thumb?: string;
  duration_s: number;
  concept: string;
  concept_id: string;
  track: string;
  persona: Persona;
  liked: boolean;
  saved: boolean;
  comments: number;
  revisit?: boolean;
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
  persona: { name: string; handle: string; color: string } | null;
  pending?: boolean;
};

export type Notification = {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  video_id: number | null;
  comment_id: number | null;
  created_at: string;
  read_at: string | null;
  color: string | null;
};

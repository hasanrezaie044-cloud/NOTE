export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  /** data URL — stored locally in the browser */
  dataUrl: string;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  color: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  attachments: Attachment[];
}

export interface NoteColor {
  id: string;
  name: string;
  /** soft paper tint */
  soft: string;
  /** cover / accent */
  deep: string;
  /** ink on the accent */
  ink: string;
}

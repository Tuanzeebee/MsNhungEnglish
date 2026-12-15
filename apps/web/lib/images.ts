// Placeholder photos from Unsplash (free for commercial use), same set as legacy-html.
// To use real photos: put files in public/img/ and change the value to '/img/ten-anh.jpg'.
const unsplash = (id: string) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&crop=faces&q=80`;

export const IMG = {
  womanHeadphones: unsplash('1758612214844-8e3a0ff255c3'),
  girlWriting: unsplash('1514369118554-e20d93546b30'),
  manDenim: unsplash('1544168190-79c17527004f'),
  womanLaptop: unsplash('1713946598521-3a196fed3643'),
  kidTablet: unsplash('1704748082631-84621da1dc59'),
  kidSmile: unsplash('1704748082614-8163a88e56b8'),
  manHeadphones: unsplash('1513258496099-48168024aec0'),
  manLaptop: unsplash('1758874573194-a98be0ed3ff5'),
  teacherKids: unsplash('1761208662734-fb46f1398551'),
  kidsCraft: unsplash('1588072432904-843af37f03ed'),
  deskStudy: unsplash('1728455635901-bb16530faf40'),
  classroom: unsplash('1588075592446-265fd1e6e76f'),
} as const;

export type ImageKey = keyof typeof IMG;

// Exam cover color → photo (legacy COVER_IMG).
export const COVER_IMG: Record<string, ImageKey> = {
  blue: 'manHeadphones',
  mint: 'girlWriting',
  peach: 'womanLaptop',
  cream: 'deskStudy',
};

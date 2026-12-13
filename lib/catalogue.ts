import type { Anime } from "@/lib/tmdb";

/**
 * The rack slate — the titles ToonsWorld always has on hand.
 * Artwork is real: official key art (banners) and cover plates pulled from
 * AniList's public CDN, so the rails never fall back to stock imagery.
 * If a valid TMDb key is configured, the live TMDb rails take over instead.
 */
const B = (id: string) =>
  `https://s4.anilist.co/file/anilistcdn/media/anime/banner/${id.endsWith(".jpg") ? id : `${id}.jpg`}`;
const C = (id: string) => `https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/${id}`;

export const CATALOGUE: Anime[] = [
  {
    id: 1735,
    mediaType: "tv",
    title: "Naruto Shippuden",
    overview:
      "Two and a half years after leaving the Hidden Leaf Village for intense training, Naruto Uzumaki returns to rejoin Team 7 and hunt the Akatsuki — and to drag Sasuke home.",
    poster: C("bx1735-kGfVm0YqCPcu.png"),
    backdrop: B("1735"),
    rating: 8.2,
    year: "2007",
    genres: ["Action", "Adventure", "Ninja"],
    language: "ja",
    episodeRunTime: 24,
    status: "Ended",
  },
  {
    id: 113415,
    mediaType: "tv",
    title: "Jujutsu Kaisen",
    overview:
      "Hardship, regret, shame: the negative feelings humans feel become Curses that lurk in everyday life. Yuji Itadori swallows a cursed talisman and enters that war.",
    poster: C("bx113415-LHBAeoZDIsnF.jpg"),
    backdrop: B("113415-jQBSkxWAAk83.jpg"),
    rating: 8.4,
    year: "2020",
    genres: ["Action", "Supernatural", "Drama"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 101922,
    mediaType: "tv",
    title: "Demon Slayer: Kimetsu no Yaiba",
    overview:
      "It is the Taisho Period. Tanjiro, a kindhearted charcoal seller, finds his family slaughtered and his sister Nezuko transformed into a demon — and takes up the sword.",
    poster: C("bx101922-WBsBl0ClmgYL.jpg"),
    backdrop: B("101922-33MtJGsUSxga.jpg"),
    rating: 8.2,
    year: "2019",
    genres: ["Action", "Fantasy", "Drama"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 127230,
    mediaType: "tv",
    title: "Chainsaw Man",
    overview:
      "Denji lives a rock-bottom life harvesting devil corpses with the Chainsaw Devil Pochita. Betrayed and killed, he makes a contract and wakes as Chainsaw Man.",
    poster: C("bx127230-DdP4vAdssLoz.png"),
    backdrop: B("127230-o8IRwCGVr9KW.jpg"),
    rating: 8.3,
    year: "2022",
    genres: ["Action", "Horror", "Supernatural"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 16498,
    mediaType: "tv",
    title: "Attack on Titan",
    overview:
      "Several hundred years ago humans were nearly exterminated by Titans. A small percentage survived behind walls — until the day the wall broke.",
    poster: C("bx16498-buvcRTBx4NSm.jpg"),
    backdrop: B("16498-8jpFCOcDmneX.jpg"),
    rating: 8.5,
    year: "2013",
    genres: ["Action", "Drama", "Mystery"],
    language: "ja",
    episodeRunTime: 24,
    status: "Ended",
  },
  {
    id: 140960,
    mediaType: "tv",
    title: "Spy x Family",
    overview:
      "A master spy must build a fake family to infiltrate a school. None of them know what the others really are: spy, assassin, telepath.",
    poster: C("bx140960-Kb6R5nYQfjmP.jpg"),
    backdrop: B("140960-Z7xSvkRxHKfj.jpg"),
    rating: 8.3,
    year: "2022",
    genres: ["Comedy", "Action", "Slice of Life"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 116674,
    mediaType: "tv",
    title: "Bleach: Thousand-Year Blood War",
    overview:
      "Ichigo Kurosaki returns to fight the Wandenreich — the Quincy empire that declares war on Soul Society and the Soul King himself.",
    poster: C("bx116674-p3zK4PUX2Aag.jpg"),
    backdrop: B("116674-l2YlIyJzvGSV.jpg"),
    rating: 8.8,
    year: "2022",
    genres: ["Action", "Adventure", "Supernatural"],
    language: "ja",
    episodeRunTime: 24,
    status: "Ended",
  },
  {
    id: 20,
    mediaType: "tv",
    title: "Naruto",
    overview:
      "A hyperactive, knuckle-headed ninja lives in the Hidden Leaf Village with the nine-tailed fox sealed inside him, determined to become Hokage.",
    poster: C("bx20-dE6UHbFFg1A5.jpg"),
    backdrop: B("20-HHxhPj5JD13a.jpg"),
    rating: 8.0,
    year: "2002",
    genres: ["Action", "Adventure", "Comedy"],
    language: "ja",
    episodeRunTime: 24,
    status: "Ended",
  },
  {
    id: 101348,
    mediaType: "tv",
    title: "Vinland Saga",
    overview:
      "Thorfinn, son of one of the Vikings' greatest warriors, swears revenge on Askeladd — then ends up caught in the middle of a war for the crown of England.",
    poster: C("bx101348-2fhDFPCuMNiz.jpg"),
    backdrop: B("101348-pivKKffCAwAY.jpg"),
    rating: 8.7,
    year: "2019",
    genres: ["Action", "Drama", "Adventure"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 21355,
    mediaType: "tv",
    title: "Re:ZERO − Starting Life in Another World",
    overview:
      "Subaru Natsuki is killed in a back alley and wakes at the same moment — cursed to return to it every time he dies, protecting the girl he just met.",
    poster: C("bx21355-wRVUrGxpvIQQ.jpg"),
    backdrop: B("21355-f9SjOfEJMk5P.jpg"),
    rating: 8.1,
    year: "2016",
    genres: ["Fantasy", "Psychological", "Drama"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 151801,
    mediaType: "tv",
    title: "Mashle: Magic and Muscles",
    overview:
      "In a world where magic is used by everyone, Mash Burnedead has a secret: he can't use any. He solves every problem with raw strength and cream puffs.",
    poster: C("bx151801-XxVf22Le6C8o.png"),
    backdrop: B("151801-zBFaJMIJFWfS.jpg"),
    rating: 7.6,
    year: "2023",
    genres: ["Comedy", "Fantasy", "Action"],
    language: "ja",
    episodeRunTime: 24,
    status: "Ended",
  },
  {
    id: 151807,
    mediaType: "tv",
    title: "Solo Leveling",
    overview:
      "The world's weakest hunter, Seong Jin-U, is brutally slain in a high-ranking dungeon — and comes back with the System, a program only he can see.",
    poster: C("bx151807-it355ZgzquUd.png"),
    backdrop: B("151807-37yfQA3ym8PA.jpg"),
    rating: 8.0,
    year: "2024",
    genres: ["Action", "Adventure", "Fantasy"],
    language: "ko",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 177709,
    mediaType: "tv",
    title: "Sakamoto Days",
    overview:
      "Taro Sakamoto was the greatest hitman alive — until love made him retire. Now he runs a convenience store and fights to keep his quiet life that way.",
    poster: C("bx177709-e5Qx6RlsBgD5.png"),
    backdrop: B("177709-yeZ7ciQULJRx.jpg"),
    rating: 7.6,
    year: "2025",
    genres: ["Action", "Comedy"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 153288,
    mediaType: "tv",
    title: "Kaiju No. 8",
    overview:
      "Kafka Hibino cleans up kaiju carcasses for a living. One day a parasite turns him into Kaiju No. 8 — the very thing he was hired to dispose of.",
    poster: C("bx153288-25FBfFJzEQ5O.jpg"),
    backdrop: B("153288-JNsWuMPMAuJL.jpg"),
    rating: 8.1,
    year: "2024",
    genres: ["Action", "Sci-Fi"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 171018,
    mediaType: "tv",
    title: "Dandadan",
    overview:
      "Momo believes in ghosts, Okarun believes in aliens. They bet each other — and both turn out to be right, loudly and at the same time.",
    poster: C("bx171018-60q1B6GK2Ghb.jpg"),
    backdrop: B("171018-SpwPNAduszXl.jpg"),
    rating: 8.3,
    year: "2024",
    genres: ["Action", "Comedy", "Supernatural"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
  {
    id: 150672,
    mediaType: "tv",
    title: "Oshi no Ko",
    overview:
      "Two fans are reborn into the orbit of their idol's life and learn exactly how bright — and how cruel — the entertainment industry burns.",
    poster: C("bx150672-WqmmwZ4nMzAy.png"),
    backdrop: B("150672-ISwoA0eS722H.jpg"),
    rating: 8.4,
    year: "2023",
    genres: ["Drama", "Mystery", "Psychological"],
    language: "ja",
    episodeRunTime: 24,
    status: "Returning",
  },
];

/** Which slice of the slate to show when TMDb is unavailable. */
export function slate(kind: "trending" | "popular" | "top" | "airing" = "trending"): Anime[] {
  switch (kind) {
    case "popular":
      return CATALOGUE.slice(4, 12);
    case "top":
      return [...CATALOGUE].sort((a, b) => b.rating - a.rating).slice(0, 10);
    case "airing":
      return CATALOGUE.filter((a) => a.status === "Returning");
    default:
      return CATALOGUE;
  }
}

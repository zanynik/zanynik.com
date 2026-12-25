// Who lives on the island, what they look like and what they say.
import * as THREE from "./lib/three.module.min.js";
import { Batch, G, onPeak } from "./world.js";

/** A small person made of simple shapes. Arms and legs swing from the shoulders and hips. */
export function makePerson({ skin = "#c98a63", shirt = "#fff3dc", pants = "#3d405b", hair = "#2b2030", style = "short", size = 1, tie, apron, hat } = {}) {
  const root = new THREE.Group(), body = new THREE.Group();
  const b = new Batch(Infinity);
  b.add(G.taper, shirt, 0, 0.78, 0, { sx: 0.36, sy: 0.72, sz: 0.28 });
  b.add(G.orb, skin, 0, 1.42, 0, { sx: 0.36, sy: 0.36, sz: 0.34 });
  for (const k of [-1, 1]) {
    b.add(G.ball, "#241a2b", k * 0.13, 1.44, 0.31, { sx: 0.045, sy: 0.065, sz: 0.04 });
    b.add(G.ball, "#f08a7a", k * 0.22, 1.34, 0.26, { sx: 0.06, sy: 0.035, sz: 0.04 });
    b.add(G.ball, skin, k * 0.36, 1.41, 0, { sx: 0.07, sy: 0.09, sz: 0.06 });
  }
  b.add(G.box, "#7b2d43", 0, 1.3, 0.32, { sx: 0.11, sy: 0.025, sz: 0.03 });
  if (style !== "bald") b.add(G.orb, hair, 0, 1.53, -0.06, { sx: 0.39, sy: 0.32, sz: 0.36 });
  if (style === "bun") b.add(G.ball, hair, 0, 1.9, -0.12, { sx: 0.17, sy: 0.16, sz: 0.17 });
  if (style === "long") b.add(G.orb, hair, 0, 1.22, -0.2, { sx: 0.35, sy: 0.5, sz: 0.18 });
  if (style === "tails") for (const k of [-1, 1]) b.add(G.ball, hair, k * 0.42, 1.42, -0.08, { sx: 0.13, sy: 0.24, sz: 0.13, rz: k * 0.4 });
  if (style === "curly") for (let k = 0; k < 7; k++) b.add(G.ball, hair, Math.cos(k * 0.9) * 0.27, 1.68 + (k % 2) * 0.08, Math.sin(k * 0.9) * 0.24 - 0.05, { sx: 0.16, sy: 0.15, sz: 0.16 });
  if (tie) b.add(G.box, tie, 0, 0.88, 0.27, { sx: 0.09, sy: 0.42, sz: 0.04, rx: -0.2 });
  if (apron) b.add(G.box, apron, 0, 0.7, 0.25, { sx: 0.42, sy: 0.5, sz: 0.06, rx: -0.2 });
  if (hat === "straw") b.add(G.rod, "#f2cc6b", 0, 1.68, 0, { sx: 0.62, sy: 0.05, sz: 0.62 }).add(G.taper, "#f2cc6b", 0, 1.82, 0, { sx: 0.33, sy: 0.28, sz: 0.33 });
  if (hat === "scarf") b.add(G.orb, "#ef7b6c", 0, 1.57, -0.05, { sx: 0.41, sy: 0.31, sz: 0.38 });
  if (hat === "goggles") b.add(G.box, "#ffb52e", 0, 1.62, 0.28, { sx: 0.5, sy: 0.14, sz: 0.1 });
  body.add(b.one());
  const limb = (x, y, len, w, top, tip) => {
    const l = new Batch(Infinity);
    l.add(G.rod, top, 0, -len / 2, 0, { sx: w, sy: len, sz: w }).add(G.ball, tip, 0, -len, 0.03, { sx: w * 1.3, sy: w * 1.05, sz: w * 1.6 });
    const m = l.one();
    m.position.set(x, y, 0);
    body.add(m);
    return m;
  };
  const arms = [limb(-0.36, 1.06, 0.45, 0.075, shirt, skin), limb(0.36, 1.06, 0.45, 0.075, shirt, skin)];
  const legs = [limb(-0.14, 0.45, 0.42, 0.095, pants, "#4a2f2f"), limb(0.14, 0.45, 0.42, 0.095, pants, "#4a2f2f")];
  arms[0].rotation.z = -0.18; arms[1].rotation.z = 0.18;
  root.add(body);
  root.scale.setScalar(size);
  return { root, body, arms, legs };
}

/** Swings limbs. go: 0 standing, 1 running. */
export function animate(p, time, go, air = 0) {
  const s = Math.sin(time * 13) * go;
  p.legs[0].rotation.x = s * 0.95 - air * 0.5; p.legs[1].rotation.x = -s * 0.95 + air * 0.35;
  p.arms[0].rotation.x = -s * 0.9 - air * 0.5; p.arms[1].rotation.x = s * 0.9 - air * 0.5;
  const lift = Math.sin(time * 2.4) * 0.05 * (1 - go);
  p.arms[0].rotation.z = -0.18 - air * 1.7 + lift; p.arms[1].rotation.z = 0.18 + air * 1.7 - lift;
  p.body.position.y = Math.abs(Math.cos(time * 13)) * 0.08 * go;
  p.body.scale.y = 1 + Math.sin(time * 2.4) * 0.012;
}

// Lines starting with ">" are the player's.
const [amX, amZ] = onPeak(0.9, 25), [kaX, kaZ] = onPeak(2.8, 40);

export const GUESTS = {
  nila: {
    name: "Nila", x: -1, z: 92, face: 0, pitch: 620, where: "On the jetty, where you landed",
    look: { skin: "#a8694a", shirt: "#ffd166", pants: "#e4572e", style: "tails", size: 0.72 },
    wish: "Skip something 4 times across the sea",
    ask: ["You jingle.", "> It's my money.", "What does it do?", "> You… give it to people.", "And then they have to carry it?", "Ravi says flat round things are for skipping. Four skips and you can sit next to me tonight.", "There's dinner. On top of the mountain. Everybody's coming."],
    again: ["Hold the throw, let go when the ring is nearly full. FOUR skips. The sea's right there."],
    done: ["Four! That's the best thing money ever did.", "I'm coming tonight. Bring people. And go up light, the mountain hates pockets."],
    after: ["My record's eleven. I'm seven, so that's more than me."],
  },
  ravi: {
    name: "Ravi", x: -14, z: 38.4, face: 0, pitch: 230, where: "At the shop on the square",
    look: { skin: "#9c6244", shirt: "#84c7c5", pants: "#3d405b", style: "short", apron: "#fff3dc" },
    wish: "Take a mango to Tomu, out on the tall rock to the south-east",
    ask: ["Mangoes! The board says they serve two.", "> How much is one?", "Are you hungry?", "> Yes?", "Then it costs eating it.", "Two are yours. My friend Tomu has none, he's sulking on the tall rock out in the sea.", "I would go, but I'm built for shops."],
    again: ["Tomu's on the tall rock, south-east shore. Stepping stones. He'll pretend he isn't hungry."],
    done: ["He ate it with the skin on? That's Tomu.", "I'll shut the shop. Well, I'll walk away from it. It doesn't shut."],
    after: ["Take whatever you like. Really. It takes a few days to stop flinching."],
  },
  arjun: {
    name: "Arjun", x: 6.2, z: 25.6, face: 0.6, pitch: 190, where: "At the washhouse, beside the square",
    look: { skin: "#b87a55", shirt: "#e9ecf2", pants: "#5c677d", style: "short", tie: "#5b3f86" },
    wish: "Slide across the washhouse until every tile shines",
    ask: ["Careful, it's wet. Very wet. I may have overdone the soap.", "I used to make spreadsheets. Now I signed the board for this, and I'm terrible at it.", "> Do you need help?", "I need somebody to slide across every single tile. Fast. For cleanliness."],
    again: ["Every tile! Get a run-up. Dignity is optional."],
    done: ["Look at it! You can see the sky in it. I can see my own tie.", "Dinner. Yes. I'll bring the mop. No. I won't bring the mop."],
    after: ["Sorry, I'm almost out of your way. Ha. Old habit."],
  },
  meera: {
    name: "Meera", x: -13.5, z: 52, face: 0.4, pitch: 300, where: "By the washing lines, west of the square",
    look: { skin: "#8d5a41", shirt: "#e4572e", pants: "#7b2d43", style: "long" },
    wish: "Glide for 4 seconds without touching the ground",
    ask: ["Office shirt. In this wind. Come here.", "Arms up. There: a coat. The lining is an old sail, so mind the edges of things.", "> What do I owe you?", "A good jump. Hold jump while you fall, and stay up for four whole seconds. I want to see if my stitching flies."],
    gift: "coat",
    again: ["Find something high. Jump off. HOLD the jump. Four seconds. The windmill hill has a lovely edge."],
    done: ["I saw that from here! Not one stitch went.", "Keep it. You were always going to keep it. See you at the table."],
    after: ["Light people fly longer. I'm only mentioning it."],
  },
  dev: {
    name: "Dev", x: 35.6, z: 31.6, face: -0.5, pitch: 210, where: "At the red shed, on the way to the windmill",
    look: { skin: "#c98a63", shirt: "#4fc3c7", pants: "#2d3142", style: "curly" },
    wish: "Ride the bicycle off something properly high",
    ask: ["I had a job with Sundays in it. Now I fix bicycles for anybody who rolls one in.", "Nobody rolled one in today, so I made one. It's yours.", "> I can't just…", "You can. It's a bicycle. But I need it tested. Ride it off something stupid.", "Behind the windmill, there's a cliff. I'm not telling you to do it. I'm just pointing."],
    gift: "bike",
    again: ["Cliff. Windmill. East side. I'm just pointing."],
    done: ["And it still has both wheels?! I'm a genius.", "I'll be there tonight. I'll sleep until then. That's my other hobby."],
    after: ["If it squeaks, it's happy."],
  },
  sara: {
    name: "Sara", x: -36, z: 34, face: 1.2, pitch: 330, where: "Under the mango trees, west of the village",
    look: { skin: "#d9a07a", shirt: "#b8a1d9", pants: "#1f5f6b", style: "bun" },
    wish: "Find the 4 children hiding around the island",
    ask: ["…ninety-nine, a hundred. Oh. You're not a child.", "> What are you teaching?", "Geography. They hide, and I learn the island.", "Four of them today, and they've got too good at it. Find them for me? They giggle when you're close."],
    again: ["One loves roofs. One loves the windmill. One loves mangoes. One thinks I can't see him behind the purple house. I can't."],
    done: ["All four! I'd have been here until March.", "Dinner tonight, then. I'm teaching them seconds."],
    after: ["Tomorrow is maths. They hide and I count them."],
  },
  kabir: {
    name: "Kabir", x: 52, z: -9, face: 2.2, pitch: 170, where: "On the building site, east of the mountain",
    look: { skin: "#a8694a", shirt: "#f7b267", pants: "#7b2d43", style: "short", size: 1.08 },
    wish: "Knock down the sugar hotel",
    ask: ["Six floors. Pure sugar. A pool on the roof, if it rains.", "> It's… big.", "It's hideous. And somebody would have to rake the garden. Nobody wants to rake the garden. I asked.", "Knock it down for me. Run at it, throw things at it, ride through it. I can't. I'm the architect."],
    again: ["Go on! The lower floors first, that's how it all comes down."],
    done: ["Now THAT is architecture.", "Same sugar, smaller. And a door that doesn't lock. Come in whenever you like, everybody does.", "I'll bring dessert tonight. I have quite a lot of it."],
    after: ["Four people came in today. One just wanted to look at the wall."],
  },
  amma: {
    name: "Amma", x: amX, z: amZ, face: 0.9, pitch: 270, where: "On the third ledge of the mountain, south-east side",
    look: { skin: "#8d5a41", shirt: "#ffd166", pants: "#c8553d", hair: "#dfe3ea", style: "bun", size: 0.92 },
    wish: "Get the idlis to Bo at the windmill while they're hot",
    ask: ["You're thin. Eat.", "> How much are th… mmf.", "Good. Now these. Hot. For Bo, at the windmill. He forgets lunch, he forgets dinner, he once forgot a Tuesday.", "Hot, I said. You have a minute. Why are you still here?"],
    again: ["Cold idlis are a stone with ideas. Take new ones. Run!"],
    done: ["He ate? All of them? Good.", "I'll come tonight. Somebody has to make sure there's enough. There's always enough. I like to check."],
    after: ["You're still thin."],
  },
  rao: {
    name: "Dr. Rao", x: -37, z: -3, face: -1.4, pitch: 290, where: "At the overgrown garden, west of the mountain",
    look: { skin: "#b87a55", shirt: "#8ecb6a", pants: "#3d405b", hair: "#555b6e", style: "short", hat: "straw" },
    wish: "Run through the weeds until the garden is clear",
    ask: ["I'm a surgeon. Tuesdays I do hedges. The hedge complains less.", "> That's not a hedge, that's a jungle.", "I said I do hedges. I didn't say I do them well.", "Would you run through it? Straight through, arms out. It's extremely satisfying. I'd call it medical."],
    again: ["Straight through it! Leave no weed with any hope."],
    done: ["Oh, it's a garden! And there's a goat in it. How long has there been a goat in it?", "I'll come tonight. If anybody chokes, sit them near me."],
    after: ["The goat and I are discussing Tuesday."],
  },
  kai: {
    name: "Kai", x: kaX, z: kaZ, face: 2.6, pitch: 250, where: "On the first ledge of the mountain, west side",
    look: { skin: "#f0c39b", shirt: "#ff9ecb", pants: "#2f6690", style: "curly", hair: "#e4572e", hat: "goggles" },
    wish: "Find the drone that flew south, past the buoys",
    ask: ["I built a drone that does all the boring jobs, so naturally it left.", "> Where did it go?", "South. Past the buoys.", "> That's the edge of the map.", "Is it? Who told you?"],
    again: ["South of the jetty, past the orange buoys, then keep going. It's only a line. Somebody put it there."],
    done: ["You FLEW here? It lets you RIDE it? It only ever lets me read the manual.", "We'll both come tonight. It can do the dishes. It said it wants to. I didn't even ask."],
    after: ["Nobody's job got stolen. We just had a lot of dishes."],
  },
};
export const ORDER = Object.keys(GUESTS);

export const OTHERS = {
  tomu: { name: "Tomu", x: 46.5, z: 94.5, face: 0.8, pitch: 560, look: { skin: "#9c6244", shirt: "#4fc3c7", pants: "#ffb52e", style: "curly", size: 0.68 } },
  bo: { name: "Bo", x: 58.4, z: 22, face: -0.8, pitch: 150, look: { skin: "#e8b48c", shirt: "#c8553d", pants: "#3d2b3d", hair: "#fff3dc", style: "bald", size: 1.1 } },
  maya: { name: "Maya", x: 0.6, z: -33.6, face: 0, pitch: 310, look: { skin: "#a8694a", shirt: "#ef476f", pants: "#1f5f6b", style: "long" } },
};

export const KIDS = [
  { x: 10.6, z: 47.6, line: "Aww! I was being a chimney.", look: { shirt: "#ff6b6b", style: "short", size: 0.62 } },
  { x: 62.6, z: 14.9, line: "The windmill told you, didn't it.", look: { skin: "#f0c39b", shirt: "#8ecb6a", hair: "#c8553d", style: "tails", size: 0.6 } },
  { x: -63.5, z: 15, line: "I'm not a child, I'm a mango. …Fine.", look: { skin: "#8d5a41", shirt: "#ffb52e", style: "curly", size: 0.62 } },
  { x: -17, z: 17.9, line: "You walked right past me. Twice.", look: { skin: "#d9a07a", shirt: "#4fc3c7", style: "bun", size: 0.6 } },
];

// Things that aren't people but still answer.
export const THINGS = [
  { id: "turnstile", x: -1, z: 76.2, r: 2, verb: "Pay 1 coin", name: "Turnstile", lines: ["*clunk* THANK YOU. PLEASE PROCEED.", "> There's nothing on either side of it.", "PLEASE PROCEED."], broke: ["PLEASE INSERT COIN.", "> I could just walk around.", "…PLEASE DON'T TELL ANYONE."] },
  { id: "sign", x: 5, z: 71.2, r: 2.4, verb: "Read", name: "Sign", lines: ["WELCOME, in nine languages. Underneath, smaller:", "Nothing here has a price. Please ask us anything."] },
  { id: "board", x: 5.5, z: 39.2, r: 2.4, verb: "Read", name: "The board", board: true },
  { id: "machine", x: -17, z: 170.4, r: 2.6, verb: "Insert 1 coin", name: "Cash machine", lines: ["WELCOME. PLEASE WAIT WHILE WE FIND YOUR MONEY.", "…", "WE FOUND A CRAB."], broke: ["INSUFFICIENT FUNDS.", "> You're half buried in sand.", "INSUFFICIENT SAND."] },
];

export const MAYA = {
  early: ["You made it up! The table seats everybody, and right now it seats mostly me.", "Go and find people. Or sit down now. It's your evening."],
  some: ["{n} coming so far. I can hear them on the path.", "We can start whenever you like. Or there's still time to fetch the rest."],
  all: ["That's everybody. That's EVERYBODY. We're going to need the other bench.", "Sit down, I'll light the candle."],
};

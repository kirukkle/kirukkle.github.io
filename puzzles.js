// Each puzzle's art lives in puzzles/<id>/0.webp ... 5.webp
//   0 = the toddler scribble you start with
//   1-4 = revealed after each wrong guess
//   5 = the full illustration (shown on a win, or after the 5th wrong guess)
// `aliases` are extra accepted answers. Plurals ("cats") are accepted automatically.
window.SKETCHLE_PUZZLES = [
  { id: "001", answer: "green lantern", aliases: ["greenlantern"] },
  { id: "002", answer: "ninja", aliases: ["ninja"] }
];

// Day #1 of the game. Puzzle index = (days since this date) % number of puzzles.
window.SKETCHLE_LAUNCH_DATE = "2026-12-10";

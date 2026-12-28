# Design System: LOCU

**Idea:** precise geometry on white paper, printed with cyan and magenta plates that slip out of register when you scroll. The page then inverts to void black for the playable part.

## Color

| Token | Value | Use |
|---|---|---|
| paper | `#fafcfd` | Ground of the first half |
| ink | `#0a0e14` | Text and lines on paper |
| muted | `#55636b` | Secondary text on paper |
| void | `#060608` | Ground of projects, contact, footer |
| signal-white | `#f2fcff` | Text on void |
| steel | `#8fb0b8` | Secondary text on void |
| cyan / magenta | `#00f0ff` / `#ff1fe0` | The two plates. No third hue. |

Magenta marks the tracked point and focus outlines. Cyan is text only on void; it is unreadable on paper.

## Type

Chakra Petch (display), IBM Plex Sans (text), IBM Plex Mono (live measurements only).

## Motion

- `figure`: one set of points, two strings each, moving through ellipse, circle, ellipse, parabola and lemniscate. `HOLDS` in `main.js` sets the scroll range where each one rests.
- Plate separation and slice glitches come from scroll speed. Nothing glitches on a timer.
- `prefers-reduced-motion`: no smoothing, no separation, no glitch. Without JavaScript the copy stacks as normal text.

## Shape

Square corners, 1px rules, no shadows.

# VIT Life — Anime Chibi Sprite & Animation Spec

This file records the exact user mandate for all character sprites and animations inside `src/components/ui/FrozenPromptBar.jsx` (`src/components/ui/frozenCast.js`).

## Mandatory Naming Rule (for Image Generation / Future HD Upgrades)

Whenever generating or regenerating character artwork (AI image generation or hand-authored pixel sprite sheets), **explicitly name every character and franchise in the prompt** — never rely on vague visual descriptions alone:

| Slot ID | Explicit Character Name | Franchise | Signature Visual Identifiers |
| :--- | :--- | :--- | :--- |
| `pirate` | **Monkey D. Luffy** | *One Piece* | Woven yellow straw hat with crimson band, jet-black hair, huge grin, left-cheek scar, open crimson vest, chest X-scar, yellow waist sash, rolled blue denim shorts, sandals/skates |
| `tracksuit` | **Natsuki Subaru** | *Re:Zero* | Spiky slicked-back black hair with front tuft, sharp sanpaku eyes, dark charcoal-white-orange sporty tracksuit, fluttering white scarf, sneakers/skates |
| `skater_girl` | **Marin Kitagawa** | *My Dress-Up Darling* | Long flowing cream-blonde hair fading smoothly into rose-pink tips, magenta-pink eyes, rosy cheeks, cream cardigan, white shirt with red tie, dark pleated skirt, white ice skates *(user also referenced "Katagawa")* |
| `ronin` | **Roronoa Zoro** | *One Piece* | Short spiky moss-green hair, left-eye scar, triple gold ear-studs, dark forest-green haori coat, crimson haramaki waist sash, three katanas (Wado Ichimonji white scabbard, Enma purple trim) |

*(Additional characters can be added to the rotating cast in the same explicit-name format, e.g., **Sid** / other user-requested anime favorites, once specified.)*

## Mandatory Full-Limb Animation Rule

Every character MUST be **locally, continuously animated** — never a static cutout slid across the ice:

1. **Animated limbs on every frame:**
   - **Legs:** alternating stride / skating push frames (`walk_a`, `idle`, `walk_b`).
   - **Arms / Hands:** natural counter-swing matching leg stride; pose shift during signature action.
   - **Secondary motion:** scarf flutter (Subaru), hair flow (Marin), coat hem / sword sway (Zoro), vest/hat bounce (Luffy).
2. **Blocky / pixel-art standard:** crisp `NEAREST`-scaled pixel art (`imageSmoothingEnabled = false`) with 1px dark outlines and 3-tone shading is approved as long as each character looks unmistakably 1-to-1 like the real anime character.
3. **Distinct personality state machines (`frozenCast.js`):**
   - **Monkey D. Luffy (`hop`):** high-energy stride, joyful leap with squash-and-stretch + ice burst, `"Meat!"` / `"Let's go!"` / `"Adventure!"`.
   - **Natsuki Subaru (`pose`):** brisk jog, stops into determined ready stance + diamond spark, `"I got this!"` / `"Next exam!"` / `"No reset!"`.
   - **Marin Kitagawa (`twirl`):** wide graceful S-curve skate glide, figure-skating spin leaving frost swirl particles, `"So pretty!"` / `"Nice glide"` / `"Love this"`.
   - **Roronoa Zoro (`lost`):** steady stoic stride, playfully pauses looking left & right with `?` bubble before turning the opposite way, `"Which block?"` / `"East... right?"` / `"AB1?"`.
4. **Performance & accessibility:**
   - Local transparent PNG sprite sheets in `public/assets/chibis/` (zero external CDN requests, ~1–4 KB per sheet).
   - Automatically pauses when `document.hidden`, when user focuses/types inside `FrozenPromptBar`, or when `prefers-reduced-motion: reduce` is enabled.
   - Must render cleanly on both **Dark Mode (`#282828`)** and **Light Mode (crisp glacial `#ffffff → #f3f6fa`)** with grounded contact shadows.

# Forma

A mobile app for making 3D models with AI. Works with your own **Meshy** and **Tripo** accounts, and with free open-source engines (**TRELLIS**, **Stable Fast 3D**, **TripoSR**).

## What it does

| | Meshy | Tripo | TRELLIS | Stable Fast 3D | TripoSR |
|---|---|---|---|---|---|
| Text to 3D | yes | yes | no | no | no |
| Image to 3D | yes | yes | yes | yes | yes |
| Multi-view character (front, back, left, right) | yes | yes | yes | no | no |
| Retexture (prompt or style picture) | yes | yes | no | no | no |
| Auto-rig (humanoid, four legs) | yes | yes | no | no | no |
| Animations | yes | yes | no | no | no |
| Cost | your Meshy credits | your Tripo API credits | free | free | free |

Plus: interactive 3D viewer, version history per model, automatic rig after a character is built, export as GLB / FBX / USDZ / OBJ, and models saved on the phone.

## How the keys work

There is no Forma server. Keys are kept in the phone's secure storage and sent only to Meshy or Tripo, so every model is billed to your own credits.

- **Meshy**: key from meshy.ai → Settings → API. API access needs a paid Meshy plan. The Keys screen also offers Meshy's free test mode key (sample results, no credits).
- **Tripo**: key from developers.tripo3d.ai. API credits are separate from Tripo Studio subscription credits.
- **Free engines**: no key. They run on public Hugging Face Spaces (free shared GPUs), so they can queue and have daily limits. An optional free Hugging Face token raises the limit. Each engine's Space is editable in Keys, so you can duplicate a Space into your own account for a private queue.

## Forma Engine: your own backend
`backend/` holds a Modal GPU service (Hunyuan3D shapes, FLUX for text, background clean-up, mesh cleanup, texture paint).
Deploy it once, paste its address and token in **Keys → Forma Engine**, and the app uses it as another engine with no
Meshy or Tripo account. See `backend/README.md`. It has not been run on a real GPU yet.

## Free engines: how they are called

Free engines are not an API with a stable contract; they are Gradio demos. Forma reads each Space's own `/config`, finds the steps by function name, and fills every input the Space declares with its default, overriding only the image and a couple of quality settings. If a Space author renames something, **Keys → Test** says what is missing, and you can point the engine at another Space.

## Run it

```bash
npm install
npx expo start
```

## Build an installable Android APK for free

Push to `main` (or run the workflow by hand). GitHub Actions builds the APK and attaches it to the run under **Artifacts** (Actions tab → Build Android APK).

## Project layout

```
App.tsx                  navigation and fonts
src/theme.ts             colors, type, spacing
src/lib/meshy.ts         Meshy API v2
src/lib/tripo.ts         Tripo API v3
src/lib/gradio.ts        Hugging Face Space client
src/lib/opensource.ts    TRELLIS, Stable Fast 3D, TripoSR pipelines
src/lib/store.tsx        jobs, settings, polling, auto-rig
src/screens/             Home, Create, Library, Model, Keys
src/components/          3D viewer, tab bar, UI kit
```

Not affiliated with Meshy, Tripo, Stability AI, Microsoft or Hugging Face.

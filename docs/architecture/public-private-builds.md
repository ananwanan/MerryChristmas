# Public and private packages

Use Node 24 and npm ci. The default npm run build delegates to npm run build:public. Production packaging disables Vite public directory copying, dotenv loading and the VITE_ client prefix. The plugin emits only the named public audio tracks and the two public cat models. A postbuild scan checks paths and bytes in dist for restricted markers. The development server still serves public. Never store private assets there.

1. Start from config/christmas.example.json or an exported christmas-letter.json. Put a copy in config/christmas.local.json.
2. Optionally put a compatible, self-contained rig at assets-private/coco.glb. Use the Private appearance control. The existing loader falls back to the public model if the rig is unusable.
3. Run npm run build:private. It validates the optional letter and emits dist-private, including models/custom.glb only if supplied. With neither input this builds the public example in the separate directory.
4. Preview locally with npx vite preview --outDir dist-private --host 127.0.0.1 --port 4199 --strictPort. Use a separate port for public builds. Move downloaded private cards and JSON into output/private/. Keep dist-private out of hosting, PRs, Actions and artifact uploads.

Run npm run test:privacy to create two temporary builds with synthetic markers in the environment, an extra public file, the private letter and an override model. The test requires zero marked public files and two marked private files. It does not modify the real local inputs. CI runs the test once across the existing three shards. No additional checkout or Git history conversion is required.

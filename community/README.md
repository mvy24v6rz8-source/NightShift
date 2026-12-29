# NightShift community benchmarks

Contributing is optional. Nothing is posted by the launcher. The public file starts empty. **My PC → Benchmarks → Fetch results** retrieves the latest reviewed file from this project's main branch. Matching and ranking run locally. GitHub receives standard web request metadata.

## Add your capture

1. Select an explicit output resolution and a Session lab preset. Warm up shaders. In Performance, capture a reproducible 60-second route without menus.
2. Choose the capture and copy the JSON card in Benchmarks. Review its GPU family, output, frame generation, upscaler, preset, rates, duration and stalls.
3. [Edit the array on GitHub](https://github.com/mvy24v6rz8-source/NightShift/edit/main/community/benchmarks.json). Append the object inside the brackets, separated from any previous object by a comma. Propose the edit in a pull request. A GitHub account is required and the submission and account name are public.
4. In the pull request, describe the route, launcher version and whether mods were enabled. Never attach private logs or game files.

## Review

Maintainers should review the diff and check for realistic numbers and reproducible conditions. Accept only capture objects, never additional fields or personal details. The collection test in launcher/tests/community.test.mjs rejects duplicate cards, unknown GPUs, automatic resolution, short samples and malformed data. Keep the file below 1 MiB and 2,000 cards. Remove disputed cards through a follow-up pull request.

Three matching runs of one preset enable a manual preview. Results are self-reported, can include generated frames, and can differ by hardware, drivers, mods or route. They do not train personal recommendations.

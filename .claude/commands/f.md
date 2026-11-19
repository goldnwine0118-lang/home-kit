---
description: Kerjakan satu fase sesuai PLAN
allowed-tools: Read, Edit, Write, Bash(npm run test:*), Bash(npx tsc:*), Bash(git commit:*)
---
Fase: $ARGUMENTS
1. Baca docs/PLAN.md (hanya bagian fase ini) + src/core/types.ts.
2. Implement. Jangan baca file lain kecuali error memaksa.
3. Jalankan npx tsc --noEmit && npm test.
4. Update docs/PROGRESS.md (3 baris). Balas ≤8 baris.

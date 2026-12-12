# Vercel 배포

BlockC의 Vercel Root Directory는 저장소 루트(`/`)로 둡니다. 소스가 페이지로 노출되지 않도록 실제 공개 산출물은 반드시 `dist/public`으로 지정합니다.

`vercel.json`이 다음을 고정합니다.

- Framework: Vite
- Install: `pnpm install --frozen-lockfile`
- Build: `pnpm build:static`
- Output Directory: `dist/public`
- SPA rewrite: 모든 앱 경로를 `index.html`로 연결

Vercel에서 이전 배포 설정을 직접 지정했다면 Project Settings → Build and Deployment에서 Output Directory를 비우거나 `dist/public`으로 맞추고, 기존 `Root Directory`는 저장소 루트로 유지합니다. 저장소 루트 자체를 Output Directory로 지정하면 README, 소스 트리 및 설정 파일이 페이지로 표시될 수 있습니다.

이 배포는 정적 웹 앱입니다. Express API와 tRPC는 Vercel 정적 산출물에 포함되지 않습니다. BlockC 편집기의 블록, C 생성, 프로젝트 내보내기는 동작하지만 서버 인증/API가 필요한 기능은 별도 서버 배포가 필요합니다.

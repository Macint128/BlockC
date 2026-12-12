# BlockC 구조

확정된 Blueprint에 따라 구현한다. React 19 + Vite + TypeScript 웹, Scratch Blocks 2.2의 Scratch 렌더러, 별도 C 생성기 및 블록 ID 기반 포인터 커넥터로 구성한다. `client/src/blockc`는 편집기와 생성기, `shared/blockc`는 확장 메타데이터, `client/src/build`는 v86 Linux 컴파일 어댑터, `mobile`은 Expo iOS 클라이언트다.

편집기는 잉크색 작업 영역, 청록색 실행/연결 강조, 색상별 Scratch 블록과 고정폭 소스·터미널을 사용한다. 프로젝트 탐색기 → 블록 캔버스 → C 소스의 비대칭 IDE 레이아웃이며 좁은 화면에서는 패널 전환으로 편집 공간을 보존한다. UI는 한국어이며 C 소스와 기술 식별자는 원문을 유지한다.

프로젝트 XML·타깃·확장 목록을 버전된 JSON으로 저장한다. localStorage는 기기 내 저장이며 서버 동기화가 아니다. C 소스는 브라우저 VM에서만 실행하며 서버에서 사용자 C를 임의 실행하지 않는다. v86는 32비트 Linux이므로 PSP 교차 컴파일과 Expo Xcode 빌드는 각각 별도의 GitHub Actions 작업이다. 앱에 세션 GitHub 토큰을 복사하거나 프런트엔드에 비밀을 삽입하지 않는다.

서버는 템플릿 Express/tRPC 및 건강 상태를 유지한다. `/api/blockc/config`는 공개 저장소 이름 같은 허용된 비밀이 아닌 값만 제공한다. GitHub 빌드는 원격 Actions UI 및 저장소 워크플로에서 실행하며 별도 사용자의 GitHub 인증이 필요하다. Manus 미리보기 및 체크포인트는 관리형 프로젝트 런타임을 사용한다.

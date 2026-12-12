# BlockC 요구사항

사용자가 확정한 계획: React와 실제 Scratch Blocks를 사용해 C 블록 코딩 IDE를 만든다. 변수·연산·조건·반복·함수·입출력 블록에서 C 소스를 생성한다. 포인터의 원본은 블록 ID 커넥터로 추적하고 이름 변경 및 삭제에 대응한다. 확장 유형은 SDK와 include이며 첫 SDK는 PSPDEV다.

웹 편집기는 프로젝트 가져오기/내보내기, 로컬 저장, 생성 소스와 오류 표시, 커넥터 확인·변경을 제공한다. WebAssembly 기반 v86 안에서 실제 32비트 Linux와 C 컴파일러를 실행하는 빌드 어댑터 및 Linux 이미지 생성 절차를 제공한다. PSPDEV 교차 컴파일은 GitHub Actions Linux 컨테이너에서 수행한다. 웹 빌드, PSP EBOOT.PBP 빌드 및 Expo 기반 iOS 시뮬레이터 빌드 워크플로를 저장소에 포함한다.

Expo iOS는 같은 웹 편집기를 WebView로 재사용하고 HTTPS 배포 주소 설정, 오류 복구와 소스 공유를 제공한다. 실기기 서명 IPA는 Apple Developer 자격 및 EAS 설정이 필요하며 시뮬레이터 산출물과 구분한다. GitHub 저장소 연결은 소유자의 플랫폼 연결 절차를 따른다. 생성되지 않은 Linux 이미지, 실행하지 않은 원격 워크플로 및 서명하지 않은 iOS 앱을 성공한 빌드로 표시하지 않는다.

검증: TypeScript, 코드 생성·커넥터 단위 테스트, 웹 프로덕션 빌드, HTTP 준비 상태, Expo iOS 번들 및 가능하면 GitHub Actions 실행. Linux VM은 커널/rootfs 실제 산출물이 있어야 실행 검증 가능하다.

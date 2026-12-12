# GitHub에서 BlockC 빌드

워크플로 파일을 사용자의 GitHub 저장소에 올리면 웹 아티팩트, PSP 홈브루와 무서명 iOS 시뮬레이터 앱을 빌드할 수 있습니다. 이 작업은 저장소를 자동 생성하거나 푸시하지 않았습니다. 저장소 연결 후 사용자가 변경 사항을 푸시하고 Actions를 활성화해야 합니다.

## 워크플로와 예상 시간

| 워크플로 | 트리거 | 출력 | 예상 소요 시간 / 제한 |
| --- | --- | --- | --- |
| `ci.yml` | push, pull_request, 수동 실행 | 웹 `dist/public`, iOS JS 번들 | 각 작업 2–8분 / 20분 |
| `pspdev.yml` | PSP 예제·도구 변경, 수동 실행 | `EBOOT.PBP`, `blockc.elf` | 2–10분 / 20분 |
| `ios.yml` | 수동 실행만 | 웹 아티팩트, 무서명 시뮬레이터 `.app.zip` | 15–45분 / 네이티브 60분 |

예상 시간은 GitHub 대기열과 다운로드 캐시에 따라 달라집니다. GitHub Actions 요금은 저장소 공개 여부와 사용량에 따라 결정됩니다. 어떤 워크플로도 EAS 서비스를 자동 호출하지 않습니다.

모든 작업은 `permissions: contents: read`만 요청합니다. checkout 인증 정보를 작업 트리에 남기지 않습니다. 프런트엔드에 GitHub 토큰을 넣거나 PAT를 입력할 필요가 없습니다.

## 웹 CI

Node 22.23.4와 pnpm 10.18.0을 고정했습니다. `pnpm install --frozen-lockfile` 뒤 `pnpm check`, `pnpm test`, `pnpm build`를 순서대로 실행합니다. `dist/public`이 없으면 아티팩트 업로드가 실패합니다. 서버 출력 `dist/index.js`는 정적 웹 아티팩트에 포함하지 않습니다. API가 필요한 웹 기능은 별도로 서버를 배포해야 합니다.

같은 CI는 Ubuntu에서 `examples/linux/main.c`를 Clang으로 컴파일하고 실행합니다. PSP base64 디코더 테스트도 수행합니다. `mobile-js`는 루트 pnpm 워크스페이스와 독립적으로 `mobile/package-lock.json`을 사용해 `npm ci`를 실행합니다. 모바일 타입 검사, 보안 테스트, Expo 진단과 iOS JS export를 수행합니다.

Actions 실행 페이지의 **Artifacts**에서 `blockc-web-<commit>`을 받아 웹 호스팅에 배포하세요. 아티팩트를 만드는 작업은 웹 호스팅 배포나 모바일 앱 게시를 자동으로 하지 않습니다.

## PSP 홈브루 빌드

공식 [PSPDEV Docker 안내](https://pspdev.github.io/installation/docker.html)의 이미지 이름은 `pspdev/pspdev:latest`입니다. 이 이미지는 PSPSDK와 PSP MIPS 컴파일러를 제공합니다. `examples/psp/Makefile`은 `psp-config --pspsdk-path`로 SDK 경로를 찾아 표준 `lib/build.mak`을 포함합니다.

로컬에서 Docker가 설치되어 있다면 저장소 루트에서 실행합니다.

```bash
bash tools/psp/build.sh
```

생성물은 `examples/psp/EBOOT.PBP`와 `examples/psp/blockc.elf`입니다. `latest` 이미지는 공식 안내대로 사용하며 이미지 내용이 업데이트될 수 있습니다. 장기 재현성이 필요하면 공식 이미지의 검증된 digest로 팀이 고정하세요.

GitHub에서는 **Actions → BlockC PSP homebrew → Run workflow**를 선택합니다. `source_b64`를 비워두면 체크인된 C 샘플을 빌드합니다. BlockC 웹 UI에서 복사한 C 소스 base64를 입력하면 그 소스를 빌드합니다.

직접 입력 문자열을 만들려면 다음 예제를 사용합니다. 파일을 UTF-8로 저장하고 줄바꿈 없는 표준 base64를 복사하세요.

```bash
python3 -c 'import base64,pathlib; print(base64.b64encode(pathlib.Path("main.c").read_bytes()).decode("ascii"))'
```

디코더는 최대 48 KiB 소스와 65,536 base64 문자를 허용합니다. 잘못된 base64, NUL과 비 UTF-8 텍스트를 거부합니다. 입력은 셸에 삽입하지 않고 `SOURCE_B64` 환경 변수를 Python에서 읽습니다. 출력 경로는 `examples/psp/main.c`로 고정되어 있습니다. 사용자 소스는 PSP 모듈 선언과 유효한 `main`을 포함해야 합니다. 표준 Linux C 소스를 PSP 소스로 자동 변환하지 않습니다.

사용자 C 코드를 호스트에서 실행하지 않습니다. 컨테이너에는 PSP 예제 디렉터리만 쓰기 가능하게 마운트합니다. 네트워크를 끄고 capability를 제거하며 CPU·메모리·프로세스 수를 제한합니다. 저장소 전체나 인증 토큰은 컨테이너에 넘기지 않습니다. 원격 컴파일 작업인 만큼 신뢰하는 소스를 사용하세요.

**Artifacts → blockc-psp-<run-id>**를 내려받으세요. EBOOT.PBP는 호환 홈브루 환경의 `PSP/GAME/BlockC/EBOOT.PBP` 또는 PPSSPP에서 사용합니다. PSP 실행이나 게임 테스트는 CI에서 하지 않습니다.

## Expo SDK 54와 macOS 러너 호환성

모바일은 Expo SDK 54의 안정 패치 54.0.38을 고정했습니다. [SDK 54 릴리스](https://expo.dev/changelog/sdk-54)는 React Native 0.81과 React 19.1을 사용하며 Xcode 16.1 이상을 요구합니다. [macos-15 러너 목록](https://github.com/actions/runner-images/blob/main/images/macos/macos-15-Readme.md)에 설치된 Xcode 16.4를 명시적으로 선택합니다.

현재 npm latest SDK 58은 더 새로운 Xcode를 요구합니다. 기본 macos-15 워크플로가 지원되는 도구 조합을 사용하도록 SDK 54를 선택했습니다. 러너 선택 입력이나 지원 불가능한 버전을 요구하는 검사로 기본 빌드를 막지 않습니다. 향후 SDK를 올릴 때는 러너의 Xcode와 의존성을 함께 갱신하세요.

## iOS 시뮬레이터 아티팩트

GitHub Repository Variables에 `EXPO_PUBLIC_BLOCKC_URL`을 실제 HTTPS 배포 주소로 설정하세요. 설정하지 않아도 앱은 네이티브 URL 설정 화면으로 시작할 수 있습니다. 이 값은 번들에 공개되며 비밀 값이 아닙니다. `EXPO_TOKEN`이나 Apple 비밀 값은 시뮬레이터 작업에 필요하지 않습니다.

**Actions → BlockC iOS simulator (unsigned) → Run workflow**를 실행합니다. 기본 러너는 macos-15입니다. 웹 작업은 실제 `dist/public`을 빌드하고 업로드합니다. 네이티브 작업은 별도로 다음 명령을 수행합니다.

```bash
cd mobile
npm ci
npx expo export --platform ios --output-dir dist
npx expo prebuild --platform ios --no-install
pod install --project-directory=ios
xcodebuild -workspace ios/BlockC.xcworkspace -scheme BlockC \
  -configuration Release -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/BlockCDerivedData \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
```

생성된 `BlockC.app`은 `ditto`로 zip에 보관합니다. **blockc-ios-simulator-<run-id>** 아티팩트를 다운로드하고 Mac에서 압축을 푸세요. 실행 중인 iOS 시뮬레이터에 다음 명령으로 설치합니다.

```bash
xcrun simctl install booted /path/to/BlockC.app
xcrun simctl launch booted app.blockc.mobile
```

bundle identifier를 바꿨다면 launch 명령도 변경하세요. `.app`은 시뮬레이터 전용입니다. iPhone에 설치할 `.ipa`가 아닙니다. 웹 아티팩트는 따로 배포해야 합니다. 앱에 정적 웹 파일을 내장하지 않고 설정한 HTTPS 서버를 WebView로 엽니다.

## 실제 iPhone용 EAS 빌드

서명된 `.ipa`에는 Apple Developer 멤버십, 사용자가 소유한 bundle identifier, EAS 프로젝트와 서명 인증서/프로비저닝 프로필이 필요합니다. `mobile/eas.json`의 `production` 프로필만 준비되어 있습니다. EAS 실행 작업을 워크플로에 넣지 않아 push나 수동 시뮬레이터 빌드가 유료 EAS 작업을 시작하지 않습니다.

유료 서비스와 Apple 계정 사용에 동의한 뒤에만 다음 절차를 진행하세요. 조회한 EAS CLI 최신 버전은 28.3.0입니다.

```bash
cd mobile
npx eas-cli@28.3.0 login
npx eas-cli@28.3.0 project:init
# 발급된 실제 프로젝트 UUID를 EXPO_EAS_PROJECT_ID로 설정합니다.
# 소유한 앱 식별자를 BLOCKC_IOS_BUNDLE_IDENTIFIER로 설정합니다.
# EXPO_PUBLIC_BLOCKC_URL은 .env 또는 EAS production 환경에 설정합니다.
npx eas-cli@28.3.0 build --platform ios --profile production
```

`app.config.ts`는 `EXPO_EAS_PROJECT_ID`를 `extra.eas.projectId`로 읽습니다. 동적 config이므로 CLI가 설정을 자동 수정하지 못하면 EAS가 출력한 실제 UUID를 환경 변수에 명시하세요. EAS 원격 빌드에서도 동일한 프로젝트 ID와 배포 URL을 사용할 수 있도록 프로젝트 환경 값을 설정해야 합니다. 사용하지 않는 예제 UUID나 토큰은 체크인하지 않습니다.

향후 별도 수동 EAS 작업을 추가할 경우 `EXPO_TOKEN` secret, 설정된 프로젝트 ID와 명시적인 사용자 실행 조건을 모두 검사해야 합니다. 이 저장소의 현재 워크플로에는 그런 작업이 없습니다. production 빌드는 App Store 배포용이며 TestFlight/App Store 설치에는 Apple의 배포 절차가 필요합니다.

## 이번 작업의 실제 검증

모바일 npm 설치, TypeScript 검사, 보안 테스트 7개, Expo Doctor 18/18, iOS Hermes 번들 export를 Linux 샌드박스에서 통과했습니다. iOS 번들은 1.81 MB입니다. `expo prebuild --platform ios --no-install`로 BlockC 프로젝트·스킴과 iOS 15.1 타깃을 실제 생성했습니다. PSP 입력 검증 테스트 3개와 Linux C 예제 컴파일·실행도 통과했습니다. 세 워크플로는 actionlint 1.7.12 검사를 통과했습니다. Docker와 Xcode가 없는 환경이라 PSP EBOOT 및 네이티브 시뮬레이터 `.app`은 여기서 생성하지 않았습니다. GitHub Actions 실행은 저장소 푸시 후 확인해야 합니다.

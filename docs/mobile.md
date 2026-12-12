# BlockC iOS 앱

`mobile/`은 배포된 BlockC 웹 편집기를 여는 Expo React Native 앱입니다. 기기에서 URL을 저장하고 소스 파일을 iOS 공유 메뉴로 내보냅니다. C 컴파일러나 PSP 실행 환경을 iOS 앱에 포함하지 않습니다.

## 설치와 실행

루트 웹 프로젝트는 pnpm을 유지합니다. 모바일 폴더만 독립 npm 프로젝트이며 `mobile/package-lock.json`을 커밋합니다. 루트 `pnpm-workspace.yaml`이나 루트 잠금 파일에 모바일 의존성을 넣지 않습니다.

```bash
cd mobile
npm ci
npm run check
npm test
npx expo-doctor
npx expo export --platform ios --output-dir dist
npm start
```

Node 22.23.4를 CI에서 고정했습니다. Expo SDK 54의 최소 Node 버전은 20.19.4입니다. 설치된 주요 버전은 아래와 같습니다. 런타임 의존성은 `npx expo install ... --npm`으로 SDK 호환 버전을 선택한 뒤 정확한 버전으로 고정했습니다.

| 패키지 | 고정 버전 |
| --- | --- |
| expo | 54.0.38 |
| react / react-native | 19.1.0 / 0.81.5 |
| react-native-webview | 13.15.0 |
| @react-native-async-storage/async-storage | 2.2.0 |
| react-native-safe-area-context | 5.6.2 |
| expo-file-system | 19.0.24 |
| expo-sharing / expo-status-bar | 14.0.8 / 3.0.9 |
| expo-doctor | 1.21.9 |
| typescript / @types/react | 5.9.3 / 19.1.17 |

2026-12-12의 `npm view expo@sdk-54 version`에서 54.0.38을 확인했습니다. 현재 npm latest는 58.1.3이지만 macos-15 기본 워크플로와 호환되는 SDK 54 안정 패치 버전을 선택했습니다. canary/next는 사용하지 않습니다.

`package.json`의 npm overrides는 React 19.1.0과 React Native 0.81.5를 전체 의존성 트리에서 통일합니다. 네이티브 모듈이 중복 설치되는 잠금 파일은 Expo Doctor 검사에서 실패하므로 깨끗한 `npm ci`에서도 검증합니다.

## 실제 배포 URL

첫 실행 시 기본 URL이 없으면 한국어 연결 설정 화면이 열립니다. 신뢰하는 BlockC 서버의 HTTPS URL을 입력하고 **저장하고 연결**을 누릅니다. 상단 **설정**에서 주소를 바꿀 수 있습니다. AsyncStorage 값이 빌드 환경의 기본값보다 우선하며 앱 삭제 시 사라집니다. 저장 실패 시 편집기로 진행하지 않습니다.

빌드에 기본 주소를 넣으려면 `mobile/.env.example`을 `.env`로 복사하고 다음 값을 실제 주소로 바꿉니다.

```dotenv
EXPO_PUBLIC_BLOCKC_URL=https://your-real-blockc-domain.example
```

예제 주소는 실제 서비스가 아닙니다. 앱에 유효한 기본값이 없으면 설정 화면에서 연결할 수 있습니다. `EXPO_PUBLIC_*` 값은 번들에 공개되므로 토큰이나 비밀번호를 넣지 않습니다. GitHub에서는 Repository Variables의 `EXPO_PUBLIC_BLOCKC_URL`에 주소를 설정합니다.

iPhone의 `localhost`는 iPhone 자신입니다. 개발 컴퓨터의 `localhost:3000`으로 연결하지 않습니다. 이 앱은 HTTP, localhost, `.local`, IP 리터럴, 사용자명/비밀번호가 포함된 URL을 거부합니다. 공개 HTTPS 도메인과 유효한 인증서를 사용하세요. 원래 URL의 경로는 유지하고 해시만 제거합니다.

## WebView 접근 제한

앱이 저장한 HTTPS URL의 **정확한 origin**만 WebView 탐색과 브리지 메시지 처리에 허용합니다. 같은 origin의 다른 경로는 허용하지만 다른 도메인·포트, HTTP, `file:`, `data:`, `javascript:`와 외부 앱 스킴은 차단합니다. 외부 URL을 자동으로 Safari나 다른 앱에 넘기지 않습니다. 교차 origin 로그인 리디렉션이 필요한 서버는 같은 origin 세션 흐름을 제공해야 합니다.

`originWhitelist={['*']}`는 외부 스킴을 허용하기 위한 설정이 아닙니다. React Native WebView가 미등록 URL을 자동으로 외부 앱에 넘기는 동작을 막기 위해 모든 요청을 콜백에 전달합니다. `onShouldStartLoadWithRequest`에서 정확한 HTTPS origin을 검사하고 그 외 요청에 `false`를 반환합니다. 탐색 상태도 다시 검사합니다.

파일 접근, 혼합 콘텐츠, 자동 새 창과 외부 origin 탐색을 꺼 두었습니다. 기본 브리지는 메인 프레임에만 주입합니다. 서버 자체와 같은 origin의 스크립트는 앱이 신뢰하는 코드입니다. 운영 서버는 CSP로 외부 스크립트와 iframe을 제한해야 합니다. 출처 검사는 로그인이나 서버 인증을 대신하지 않습니다.

로딩 표시, 30초 연결 제한, HTTP/네트워크 오류 화면과 다시 시도를 제공합니다. iOS WebView 프로세스 종료도 재연결 화면으로 처리합니다.

## 웹 → 네이티브 내보내기

웹 UI는 다음 메시지를 전송합니다. Expo 브라우저가 아닌 일반 브라우저에서는 기존 웹 다운로드를 계속 사용하면 됩니다.

```ts
window.ReactNativeWebView?.postMessage(JSON.stringify({
  type: 'blockc:export',
  filename: 'main.c',
  content: generatedSource,
}));

window.ReactNativeWebView?.postMessage(JSON.stringify({
  type: 'blockc:status',
  status: 'ready',
  message: '코드 생성 완료',
}));
```

셸은 JSON 데이터만 읽습니다. C나 JavaScript 소스는 실행하지 않습니다. 파일 경로 구분자와 위험한 이름은 정리하고, `.c`, `.h`, `.js`, `.json`, `.txt` 확장자를 허용합니다. 다른 확장자는 `.txt`를 붙입니다. UTF-8 소스는 최대 1 MiB입니다. 동시에 여러 공유 창을 열지 않습니다.

`expo-file-system`의 전용 임시 디렉터리에 텍스트를 쓰고 `expo-sharing`으로 공유합니다. **파일에 저장** 또는 원하는 앱을 선택하세요. 강제 MIME/UTI로 `.c`나 `.js`를 `.txt`로 바꾸지 않습니다. 공유 API를 사용할 수 없으면 안전한 텍스트 `Share.share`로 대체합니다. 공유 창을 닫으면 임시 파일을 삭제합니다. 공유 창 종료는 파일 저장 완료를 뜻하지 않습니다.

웹은 다음 이벤트로 네이티브 상태를 받을 수 있습니다. `share-closed`, `busy`, `error`를 사용합니다.

```ts
window.addEventListener('blockc:native-status', (event) => {
  console.log((event as CustomEvent).detail);
});
```

셸은 `window.BlockCNative`와 `blockc:native-ready` 이벤트도 제공합니다. 내보내기 소스 본문은 상태 전달 JavaScript에 삽입하지 않습니다.

## iOS 빌드와 기기 설치

로컬 네이티브 빌드에는 macOS, Xcode 16.1 이상, CocoaPods가 필요합니다. SDK 54는 React Native 0.81을 사용하고 iOS 15.1 이상을 대상으로 합니다. GitHub는 macos-15에 설치된 Xcode 16.4를 선택합니다.

```bash
cd mobile
npm ci
npx expo prebuild --platform ios --no-install
pod install --project-directory=ios
# Xcode에서 ios/BlockC.xcworkspace 열기 또는 npm run ios
```

자동 생성된 `ios/`는 추적하지 않습니다. 네이티브 설정은 `app.config.ts`에 기록합니다. 기본 bundle identifier `app.blockc.mobile`은 예시이며 배포 전에 소유한 식별자로 변경하세요. Expo Go는 설치된 앱이 해당 SDK를 지원할 때만 사용합니다.

GitHub의 `ios.yml`은 macos-15에서 무서명 시뮬레이터 `.app`을 만들도록 구성했습니다. 실제 기기에 설치할 서명된 `.ipa`를 만들지 않습니다. 최신 App Store 제출 요구사항은 시뮬레이터 검증과 별도로 확인해야 합니다. 자세한 설정은 [GitHub 빌드 안내](github-build.md)를 참고하세요.

## 실제 검증 결과

Linux 샌드박스에서 `npm run check`, 보안 테스트 7개, `npx expo-doctor`의 18개 검사와 `expo export --platform ios`를 통과했습니다. iOS Hermes 번들 1.81 MB와 `metadata.json`이 생성되었습니다. `expo prebuild --platform ios --no-install`도 완료하여 BlockC 프로젝트·스킴과 iOS 15.1 타깃을 확인했습니다. 브라우저 테스트, 실제 iPhone 공유 메뉴, CocoaPods 설치, Xcode 빌드와 Apple 서명은 실행하지 않았습니다.

`npm audit --omit=dev`는 moderate 19건과 high 3건을 보고했습니다. high 항목은 image-size, postcss와 tar입니다. 호환 범위의 `npm audit fix` 실행 후에도 경고가 남았습니다. SDK 호환성을 깨뜨리는 강제 SDK 업그레이드는 적용하지 않았습니다. 빌드 도구로 신뢰하지 않는 아카이브·이미지를 처리하지 말고 운영 배포 전에 SDK와 패치 버전을 재검토하세요.

## 공식 문서

- [Expo SDK 54 릴리스와 도구 최소 버전](https://expo.dev/changelog/sdk-54)
- [Expo FileSystem SDK 54](https://docs.expo.dev/versions/v54.0.0/sdk/filesystem/)
- [Expo Sharing SDK 54](https://docs.expo.dev/versions/v54.0.0/sdk/sharing/)
- [Apple Xcode 시스템 요구사항](https://developer.apple.com/support/xcode/)

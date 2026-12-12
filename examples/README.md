# BlockC C 예제

`linux/main.c`는 표준 C 포인터 예제입니다. Ubuntu의 Clang/GCC로 `cc -std=c11 -Wall -Wextra -Werror examples/linux/main.c -o /tmp/blockc-example && /tmp/blockc-example`을 실행할 수 있습니다. 이 프로그램은 PSP 프로그램이 아닙니다.

`psp/main.c`는 실제 PSPSDK 홈브루 예제이며 `PSP_MODULE_INFO`, 사용자 메인 스레드, 디버그 화면, 컨트롤러, 종료 콜백을 사용합니다. START 또는 HOME으로 종료합니다. 일반 Linux 컴파일러로는 PSP 헤더나 MIPS 타깃을 빌드할 수 없습니다. 루트에서 `bash tools/psp/build.sh`를 실행하면 공식 Docker 이미지 `pspdev/pspdev:latest`로 `examples/psp/EBOOT.PBP`와 `examples/psp/blockc.elf`가 생성됩니다.

EBOOT.PBP는 호환되는 PSP 홈브루 환경의 `PSP/GAME/BlockC/EBOOT.PBP`에 복사하거나 PPSSPP에서 실행합니다. 공식 순정 펌웨어에서 실행된다고 보장하지 않으며, 기기 수정 방법이나 상용 게임 파일은 포함하지 않습니다. CI는 C 소스를 컴파일할 뿐 PSP 코드를 GitHub 호스트에서 실행하지 않습니다.

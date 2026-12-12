#include <pspkernel.h>
#include <pspdebug.h>
#include <pspctrl.h>

PSP_MODULE_INFO("BlockC", 0, 1, 0);
PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER | THREAD_ATTR_VFPU);

static int exit_callback(int arg1, int arg2, void *common)
{
    (void)arg1;
    (void)arg2;
    (void)common;
    sceKernelExitGame();
    return 0;
}

static int callback_thread(SceSize args, void *argp)
{
    (void)args;
    (void)argp;
    const int callback = sceKernelCreateCallback("BlockC Exit", exit_callback, NULL);
    if (callback >= 0) {
        sceKernelRegisterExitCallback(callback);
    }
    sceKernelSleepThreadCB();
    return 0;
}

int main(void)
{
    const int thread = sceKernelCreateThread("BlockC Callbacks", callback_thread, 0x11, 0x1000, 0, NULL);
    if (thread >= 0) {
        sceKernelStartThread(thread, 0, NULL);
    }

    pspDebugScreenInit();
    pspDebugScreenSetTextColor(0x00efda39);
    pspDebugScreenPrintf("BlockC / PSP\n\n");
    pspDebugScreenSetTextColor(0x00ffffff);
    pspDebugScreenPrintf("Hello from real C and PSPSDK!\n");
    pspDebugScreenPrintf("Press START to exit. HOME is also supported.\n");

    sceCtrlSetSamplingCycle(0);
    sceCtrlSetSamplingMode(PSP_CTRL_MODE_DIGITAL);
    for (;;) {
        SceCtrlData pad;
        sceCtrlPeekBufferPositive(&pad, 1);
        if ((pad.Buttons & PSP_CTRL_START) != 0) {
            break;
        }
        sceKernelDelayThread(16000);
    }
    sceKernelExitGame();
    return 0;
}

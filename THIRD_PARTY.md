# Third-party software

BlockC depends on the following open-source components. Their original copyright and license notices apply independently of BlockC's application code.

| Component                              | Version/source                                          | License                                                    | Use                                              |
| -------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| Scratch Blocks                         | scratch-blocks 2.2.19, scratchfoundation/scratch-blocks | Apache-2.0                                                 | Real Scratch renderer and block editor           |
| Blockly                                | blockly 12.4.1                                          | Apache-2.0                                                 | Workspace infrastructure                         |
| v86                                    | v86 0.5.494, copy/v86                                   | BSD-2-Clause plus bundled third-party notices              | x86-to-WebAssembly emulation                     |
| SeaBIOS / VGA BIOS binaries            | copy/v86/bios                                           | Upstream firmware licenses; see respective source projects | Guest boot firmware                              |
| PSPDEV / PSPSDK                        | pspdev/pspdev and pspdev/pspsdk                         | Individual packages' licenses                              | PSP cross-compiler SDK in CI                     |
| Buildroot / Linux / TinyCC             | Image build recipe                                      | Respective GPL/LGPL and package licenses                   | Linux guest build image                          |
| React                                  | React 19                                                | MIT                                                        | Web interface                                    |
| Expo / React Native                    | mobile/package.json                                     | MIT                                                        | iOS client                                       |
| Lucide                                 | lucide-react                                            | ISC                                                        | Interface icons and Blocks icon used as branding |
| Manrope / IBM Plex Mono / Noto Sans KR | Google Fonts                                            | SIL Open Font License                                      | UI and code fonts                                |

The checked-in v86.wasm is copied from the pinned npm package. BIOS binaries come from https://github.com/copy/v86/tree/master/bios. Preserve upstream notices when redistributing firmware and Linux images. Linux-image distribution must include corresponding source/configuration as required by included licenses; the repository's image build recipe is provided for reproducibility, and does not eliminate those obligations.

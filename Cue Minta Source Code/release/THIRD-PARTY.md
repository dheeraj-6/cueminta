# CueMinta Studio third-party notices

CueMinta Studio is licensed under GPL-3.0-only. The components
below retain their respective licenses. Installation copies include the license
and notice files under `licenses` and `ui/smart-scan-models`.

| Component | Version or source | License and attribution |
| --- | --- | --- |
| FFmpeg and FFprobe | Installed independently | CueMinta invokes these as separate tools. Release packages omit both. Consult the notices from the provider of the installed build. |
| Microsoft Edge WebView2 SDK | [1.0.3537.50](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3537.50) | Microsoft BSD 3-Clause license and the SDK's third-party notice file. The Windows Evergreen runtime is maintained and licensed separately by Microsoft. |
| QRCoder | [1.6.0](https://github.com/codebude/QRCoder/tree/v1.6.0) | MIT. Copyright (c) Raffael Herrmann. |
| YAMNet | Google YAMNet v1, [myDubber ONNX conversion](https://huggingface.co/mydubber-org/yamnet-onnx/tree/fc1697c7001385c7aead5a7411cf0474a4812a5d) | Apache-2.0. Copyright Google LLC. The ONNX conversion changes the model format. |
| AudioSet class mapping | [Google AudioSet ontology](https://research.google.com/audioset/ontology/index.html) | CC BY 4.0. Class names and ontology by Google, included through the YAMNet class map. [License](https://creativecommons.org/licenses/by/4.0/). |
| Silero VAD | [6.2.2](https://github.com/snakers4/silero-vad/tree/v6.2.2) | MIT. Copyright Silero Team. |
| ONNX Runtime Web | [1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0) | MIT. Copyright Microsoft Corporation. See the bundled ONNX Runtime third-party notices, which also cover its WebAssembly build. |

Build tooling is used to generate the application. The C# compiler, its NuGet
package, and the WebView2 SDK development files are excluded from the installer.

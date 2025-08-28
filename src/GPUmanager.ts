// gpuManager.ts

export class GpuManager {
    adapter: GPUAdapter;
    device: GPUDevice;
    context: GPUCanvasContext;
    format: GPUTextureFormat;

    constructor(private canvas: HTMLCanvasElement) {}

    async initialize(): Promise<void> {
        this.adapter = await navigator.gpu?.requestAdapter();
        if (!this.adapter) {
            throw new Error("WebGPU not supported: Failed to get GPU adapter.");
        }

        this.device = await this.adapter.requestDevice();
        if (!this.device) {
            throw new Error("WebGPU not supported: Failed to get GPU device.");
        }

        this.context = this.canvas.getContext("webgpu");
        if (!this.context) {
            throw new Error("Failed to get WebGPU context.");
        }

        this.format = navigator.gpu.getPreferredCanvasFormat();
        this.context.configure({
            device: this.device,
            format: this.format,
            alphaMode: "opaque"
        });
    }
}
import { GpuManager } from "./GpuManager";
import { screen_shader } from "./graph.ts";
import { compShader } from "./comp.ts";

export class PhillipsSpectrumVisualizer {
    private gpuManager: GpuManager;
    private colorTexture: GPUTexture;
    private colorTextureView: GPUTextureView;
    private h0Texture: GPUTexture; // Added for initial spectrum
    private h0TextureView: GPUTextureView;
    private sampler: GPUSampler;
    private screenBindGroup: GPUBindGroup;
    private screenPipeline: GPURenderPipeline;
    private computePipeline: GPUComputePipeline;
    private computeBindGroup: GPUBindGroup;
    private uniformBuffer: GPUBuffer;
    private running: boolean = false; // To control render loop
    private randomSeed: number; // Added for consistent noise

    constructor(private canvas: HTMLCanvasElement) {
        this.gpuManager = new GpuManager(canvas);
        // Initialize a single random seed to be used by both CPU and GPU
        this.randomSeed = (Math.random() * 0xFFFFFFFF) >>> 0;
    }

    async initialize(): Promise<void> {
        try {
            await this.gpuManager.initialize();
            this.create_assets();
            this.create_compute_buffers();
            this.create_pipelines();
            this.running = true;
            this.render();
        } catch (error) {
            console.error("Initialization failed:", error);
            throw error;
        }
    }

    private create_assets(): void {
        const device = this.gpuManager.device;
        this.colorTexture = device.createTexture({
            size: { width: this.canvas.width, height: this.canvas.height },
            format: "rgba8unorm",
            usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC
        });
        this.colorTextureView = this.colorTexture.createView();

        // Create h0_texture for initial spectrum
        this.h0Texture = device.createTexture({
            size: { width: this.canvas.width, height: this.canvas.height },
            format: "rgba32float",
            usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST
        });
        this.h0TextureView = this.h0Texture.createView();

        this.sampler = device.createSampler({
            magFilter: "linear",
            minFilter: "linear",
        });

        // Initialize h0_texture with initial amplitudes
        // this.initializeH0Texture();
    }


    private create_compute_buffers(): void {
        const device = this.gpuManager.device;
        const Nx = this.canvas.width >>> 0;
        const Ny = this.canvas.height >>> 0;
        const Lx = 100.0;
        const Ly = 100.0;
        const windSpeed = 31.0;
        const gravity = 9.81;
        const windDir = { x: -1.0 / Math.SQRT2, y: 1.0 / Math.SQRT2 }; // Normalized
        const L = 100;
        const amplitude = 100; // FIX: Use Phillips constant A
        const visualizationMode = 3; // Set to 3 for time-dependent visualization
        const maxValue = 0.05; // Adjusted for better visualization scale
        const randomSeed = this.randomSeed; // FIX: Use the class-level seed

        const byteSize = 64; // Total size of the buffer
        const buf = new ArrayBuffer(byteSize);
        const f32 = new Float32Array(buf);
        const u32 = new Uint32Array(buf);

        // Pack data according to WGSL std140 layout rules
        f32[0] = windSpeed;        // offset 0
        f32[2] = windDir.x;        // offset 8
        f32[3] = windDir.y;        // offset 12
        f32[4] = gravity;          // offset 16
        f32[5] = amplitude;        // offset 20
        f32[6] = L;                // offset 24
        u32[8] = Nx;               // offset 32
        u32[9] = Ny;               // offset 36
        f32[10] = Lx;              // offset 40
        f32[11] = Ly;              // offset 44
        u32[12] = visualizationMode;// offset 48
        f32[13] = maxValue;        // offset 52
        u32[14] = randomSeed;      // offset 56
        f32[15] = 0.0;             // offset 60 (time)

        this.uniformBuffer = device.createBuffer({
            size: byteSize,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });

        device.queue.writeBuffer(this.uniformBuffer, 0, buf);
    }

    updateTime(): void {
        const t = performance.now() / 1000.0;
        this.gpuManager.device.queue.writeBuffer(
            this.uniformBuffer,
            60, // Offset for time variable in the uniform buffer
            new Float32Array([t])
        );
    }

    private create_pipelines(): void {
        const device = this.gpuManager.device;

        // Compute pipeline
        const computeLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.COMPUTE,
                    storageTexture: {
                        access: "write-only",
                        format: "rgba8unorm",
                        viewDimension: "2d"
                    }
                },
                {
                    binding: 1,
                    visibility: GPUShaderStage.COMPUTE,
                    buffer: { type: "uniform" }
                },
                {
                    binding: 2,
                    visibility: GPUShaderStage.COMPUTE,
                    storageTexture: {
                        access: "read-only",
                        format: "rgba32float",
                        viewDimension: "2d"
                    }
                }
            ]
        });

        this.computeBindGroup = device.createBindGroup({
            layout: computeLayout,
            entries: [
                { binding: 0, resource: this.colorTextureView },
                { binding: 1, resource: { buffer: this.uniformBuffer } },
                { binding: 2, resource: this.h0TextureView }
            ]
        });

        this.computePipeline = device.createComputePipeline({
            layout: device.createPipelineLayout({
                bindGroupLayouts: [computeLayout]
            }),
            compute: {
                module: device.createShaderModule({ code: compShader }),
                entryPoint: "main"
            }
        });

        // Screen pipeline
        const screenLayout = device.createBindGroupLayout({
            entries: [
                { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
                {
                    binding: 1,
                    visibility: GPUShaderStage.FRAGMENT,
                    texture: { sampleType: "float", viewDimension: "2d" }
                },
            ]
        });

        this.screenBindGroup = device.createBindGroup({
            layout: screenLayout,
            entries: [
                { binding: 0, resource: this.sampler },
                { binding: 1, resource: this.colorTextureView },
            ]
        });

        this.screenPipeline = device.createRenderPipeline({
            layout: device.createPipelineLayout({ bindGroupLayouts: [screenLayout] }),
            vertex: {
                module: device.createShaderModule({ code: screen_shader }),
                entryPoint: "vert_main",
            },
            fragment: {
                module: device.createShaderModule({ code: screen_shader }),
                entryPoint: "frag_main",
                targets: [{ format: this.gpuManager.format }],
            },
            primitive: { topology: "triangle-list" },
        });
    }

    private render = (): void => {
        if (!this.running) return;

        this.updateTime();
        const device = this.gpuManager.device;
        const context = this.gpuManager.context;

        const commandEncoder = device.createCommandEncoder();

        // Compute pass
        const computePassEncoder = commandEncoder.beginComputePass();
        computePassEncoder.setPipeline(this.computePipeline);
        computePassEncoder.setBindGroup(0, this.computeBindGroup);
        const workgroupsX = Math.ceil(this.canvas.width / 16); // Match workgroup size
        const workgroupsY = Math.ceil(this.canvas.height / 16);
        computePassEncoder.dispatchWorkgroups(workgroupsX, workgroupsY);
        computePassEncoder.end();

        // Render pass
        const renderPassDescriptor: GPURenderPassDescriptor = {
            colorAttachments: [{
                view: context.getCurrentTexture().createView(),
                loadOp: "clear",
                storeOp: "store",
                clearValue: [0.0, 0.0, 0.0, 1.0]
            }],
        };

        const renderPassEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);
        renderPassEncoder.setPipeline(this.screenPipeline);
        renderPassEncoder.setBindGroup(0, this.screenBindGroup);
        renderPassEncoder.draw(6, 1, 0, 0);
        renderPassEncoder.end();

        device.queue.submit([commandEncoder.finish()]);

        requestAnimationFrame(this.render);
    }

    // Method to stop the render loop
    public stop(): void {
        this.running = false;
    }
}
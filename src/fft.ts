export const fftShader = `
struct IFFTParams {
    direction: u32, // 0 for horizontal, 1 for vertical
    pass_index: u32,  // The current pass (from 0 to log2(N)-1)
    gridSize: u32,
};

@group(0) @binding(0) var input_texture: texture_2d<f32>;
@group(0) @binding(1) var output_texture: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> params: IFFTParams;

// Helper for complex number multiplication
fn complexMul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
    return vec2<f32>(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

// The core "butterfly" operation of the IFFT
fn fft_butterfly(val1: vec2<f32>, val2: vec2<f32>, twiddle: vec2<f32>) -> vec2<f32> {
    let term = complexMul(val2, twiddle);
    return val1 + term;
}

const PI: f32 = 3.14159265359;

@compute @workgroup_size(16, 16, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
    if (id.x >= params.gridSize || id.y >= params.gridSize) {
        return;
    }

    let coords = vec2<i32>(i32(id.x), i32(id.y));
    let N = f32(params.gridSize);

    // Determine the stride and group for this pass
    let k = f32(params.pass_index);
    let m = pow(2.0, k + 1.0);
    let p = pow(2.0, k);

    // Calculate the twiddle factor. For IFFT, the exponent is positive.
    let angle_base = 2.0 * PI / m;

    var twiddle: vec2<f32>;
    var index1: vec2<i32>;
    var index2: vec2<i32>;

    if (params.direction == 0u) { // Horizontal pass
        let reversed_x = bitReverse(id.x, u32(log2(N)));
        let j = f32(floor(f32(reversed_x) / m));
        let l = f32(reversed_x) - j * m;
        
        index1 = vec2<i32>(i32(l + j * m), i32(id.y));
        index2 = vec2<i32>(i32(l + p + j * m), i32(id.y));
        
        let angle = angle_base * l;
        twiddle = vec2<f32>(cos(angle), sin(angle));

    } else { // Vertical pass
        let reversed_y = bitReverse(id.y, u32(log2(N)));
        let j = f32(floor(f32(reversed_y) / m));
        let l = f32(reversed_y) - j * m;
        
        index1 = vec2<i32>(i32(id.x), i32(l + j * m));
        index2 = vec2<i32>(i32(id.x), i32(l + p + j * m));

        let angle = angle_base * l;
        twiddle = vec2<f32>(cos(angle), sin(angle));
    }
    
    // Load the two complex values from the input texture
    let val1 = textureLoad(input_texture, index1, 0).xy;
    let val2 = textureLoad(input_texture, index2, 0).xy;

    // Perform the butterfly operation
    let result = fft_butterfly(val1, val2, twiddle);
    
    // After the final pass, we should scale by 1/N^2. This is often done
    // in the final rendering shader for convenience.
    textureStore(output_texture, coords, vec4<f32>(result, 0.0, 1.0));
}

// Helper to reverse bits, needed for some FFT algorithms
fn bitReverse(n_in: u32, bits: u32) -> u32 {
    // FIX: Copy immutable parameter 'n_in' to a mutable local variable 'n'
    var n = n_in;
    var reversed_n = n;
    // FIX: 'count' must be mutable, so use 'var' instead of 'let'
    var count = bits - 1u;

    n >>= 1u;
    while (n > 0u) {
        reversed_n = (reversed_n << 1u) | (n & 1u);
        count -= 1u;
        n >>= 1u;
    }

    return (reversed_n << count) & ((1u << bits) - 1u);
}
`;
export const compShader = `
struct PhillipsParams {
    windSpeed: f32,                 // V (wind speed in m/s)
    windDirection: vec2<f32>,       // Normalized wind direction vector
    gravity: f32,                   // g (9.81 m/s^2)
    amplitude: f32,                 // A = g^2 / V^4
    L: f32,                        // L = V^2 / g (largest wave size)
    gridSize: vec2<u32>,           // Grid dimensions (N, M)
    domainSize: vec2<f32>,         // Domain size (Lx, Ly)
    visualizationMode: u32,        // 0=spectrum, 1=initial amplitudes, 2=directions, 3=time-dependent
    maxValue: f32,                 // For normalization/scaling
    randomSeed: u32,               // Seed for random number generation
    time: f32                      // Current time for animation
}

// Bindings for the compute pipeline
@group(0) @binding(0) var color_buffer: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var<uniform> params: PhillipsParams;
// @group(0) @binding(2) var h0_texture: texture_storage_2d<rgba32float, read>; // Added for time-dependent spectrum

// Main compute shader entry point
@compute @workgroup_size(16, 16, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
    let coords = vec2<i32>(i32(id.x), i32(id.y));
    
    // Check bounds
    if (id.x >= params.gridSize.x || id.y >= params.gridSize.y) {
        return;
    }
    
    // Calculate wave vectors k = (kx, ky)
    let kx = getWaveVectorX(id.x);
    let ky = getWaveVectorY(id.y);
    let k = vec2<f32>(kx, ky);
    let k_mag = length(k);
    
    var color = vec4<f32>(0.0, 0.0, 0.0, 1.0);
    
    if (params.visualizationMode == 0u) {
        // Mode 0: Visualize Phillips Spectrum P(k)
        color = visualizePhillipsSpectrum(k, k_mag);
    } else if (params.visualizationMode == 1u) {
        // Mode 1: Visualize Initial Amplitudes |h0(k)|
        color = visualizeInitialAmplitudes(k, k_mag, id.xy);
    } else if (params.visualizationMode == 2u) {
        // Mode 2: Visualize Wave Directions
        color = visualizeWaveDirections(k, k_mag);
    } else if (params.visualizationMode == 3u) {
        // Mode 3: Visualize Time-Dependent Spectrum
        color = visualizeTimeDependentSpectrum(k, k_mag, vec2<u32>(id.xy));
    }
    
    textureStore(color_buffer, coords, color);
}

fn getWaveVectorX(x: u32) -> f32 {
    let n = f32(x) - f32(params.gridSize.x) * 0.5;
    return 2.0 * 3.14159265359 * n / params.domainSize.x;
}

fn getWaveVectorY(y: u32) -> f32 {
    let m = f32(y) - f32(params.gridSize.y) * 0.5;
    return 2.0 * 3.14159265359 * m / params.domainSize.y;
}

fn calculatePhillips(k: vec2<f32>, k_mag: f32) -> f32 {
    if (k_mag < 1e-6) {
        return 0.0;
    }
    
    let k_hat = k / k_mag;
    let k_dot_wind = dot(k_hat, params.windDirection);
    
    // Suppress waves moving against the wind
    // if (k_dot_wind < 0.0) {
    //     return 0.0;
    // }
    
    let kL = k_mag * params.L;
    let kL_squared = kL * kL;
    
    // Phillips spectrum formula
    let exp_term = exp(-1.0 / kL_squared);
    let k_power = k_mag * k_mag * k_mag * k_mag;
    let wind_alignment = k_dot_wind * k_dot_wind;
    
    var phillips = params.amplitude * exp_term * wind_alignment / k_power;
    
    // Add directional spreading for more realistic waves
    let directional_spread = pow(abs(k_dot_wind), 4.0);
    phillips *= directional_spread;
    
    return max(phillips, 0.0);
}

fn visualizePhillipsSpectrum(k: vec2<f32>, k_mag: f32) -> vec4<f32> {
    let spectrum_value = calculatePhillips(k, k_mag);
    
    // Logarithmic scaling for better visualization
    let log_value = log(spectrum_value + 1e-6);
    let normalized = clamp((log_value + 20.0) / 20.0, 0.0, 1.0);
    // let normalized = 1.0 / (1.0 + exp(-(spectrum_value)));
    
    // Color mapping: Blue to Red based on spectrum intensity
    let r = normalized;
    let g = normalized;
    let b = 1.0 - normalized;
    
    return vec4<f32>(r, g, b, 1.0);
}

fn visualizeInitialAmplitudes(k: vec2<f32>, k_mag: f32, coords: vec2<u32>) -> vec4<f32> {
    let spectrum_value = calculatePhillips(k, k_mag);
    
    // Generate Gaussian noise using coordinates and seed
    let noise = generateGaussianNoise(coords);
    
    // Calculate initial amplitude magnitude
    let amplitude = sqrt(spectrum_value) * 0.7071067811865476; // 1/√2
    let h0_real = noise.x * amplitude;
    let h0_imag = noise.y * amplitude;
    let h0_magnitude = sqrt(h0_real * h0_real + h0_imag * h0_imag);
    
    // Normalize for visualization
    let normalized = clamp(h0_magnitude / params.maxValue, 0.0, 1.0);
    
    // Color mapping: Grayscale for magnitude
    return vec4<f32>(normalized, normalized, normalized, 1.0);
}

fn visualizeWaveDirections(k: vec2<f32>, k_mag: f32) -> vec4<f32> {
    if (k_mag < 1e-6) {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    
    let spectrum_value = calculatePhillips(k, k_mag);
    
    if (spectrum_value < 1e-6) {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    
    // Normalize wave vector to get direction
    let k_hat = k / k_mag;
    
    // Map direction to color
    let r = clamp((k_hat.x + 1.0) * 0.5, 0.0, 1.0);
    let g = clamp((k_hat.y + 1.0) * 0.5, 0.0, 1.0);
    let b = spectrum_value / params.maxValue;
    
    return vec4<f32>(r, g, b, 1.0);
}

fn visualizeTimeDependentSpectrum(k: vec2<f32>, k_mag: f32, coords: vec2<u32>) -> vec4<f32> {
    if (k_mag < 1e-6) { 
        return vec4<f32>(0.0, 0.0, 0.0, 1.0); 
    }
    
    let spectrum_value = calculatePhillips(k, k_mag);
    let noise = generateGaussianNoise(coords);
    
    // Compute "on-the-fly" initial amplitude
    let amplitude = sqrt(spectrum_value) * 0.7071067811865476;
    let h0_k = noise * amplitude;
    
    // Compute angular frequency
    let omega = sqrt(params.gravity * k_mag);
    
    // Time evolution
    let cos_omega_t = cos(omega * params.time);
    let sin_omega_t = sin(omega * params.time);
    let exp_iwt = vec2<f32>(cos_omega_t, sin_omega_t);
    let exp_minus_iwt = vec2<f32>(cos_omega_t, -sin_omega_t);
    
    // Complex conjugate of negative k (reuse same noise but flipped coordinates)
    let noise_neg = generateGaussianNoise(coords.yx); // simple pseudo flip
    let h0_neg_k_conj = vec2<f32>(noise_neg.x * amplitude, -noise_neg.y * amplitude);
    
    let h_k_t = complexMul(h0_k, exp_iwt) + complexMul(h0_neg_k_conj, exp_minus_iwt);
    
    // Visualize magnitude
    let magnitude = sqrt(h_k_t.x * h_k_t.x + h_k_t.y * h_k_t.y);
    let normalized = clamp(magnitude / params.maxValue, 0.0, 1.0);
    
    return vec4<f32>(normalized, normalized, normalized, 1.0);
}

// Complex multiplication helper
fn complexMul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
    return vec2<f32>(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

fn hash(p: vec2<u32>) -> u32 {
    var x = p.x;
    var y = p.y;
    
    x = x ^ (params.randomSeed << 16u);
    y = y ^ (params.randomSeed >> 16u);
    
    x = (x ^ 61u) ^ (x >> 16u);
    x = x + (x << 3u);
    x = x ^ (x >> 4u);
    x = x * 0x27d4eb2du;
    x = x ^ (x >> 15u);
    
    y = (y ^ 61u) ^ (y >> 16u);
    y = y + (y << 3u);
    y = y ^ (y >> 4u);
    y = y * 0x27d4eb2du;
    y = y ^ (y >> 15u);
    
    return x ^ y;
}

fn hashToFloat(h: u32) -> f32 {
    return f32(h) / 4294967295.0;
}

fn generateUniformPair(coords: vec2<u32>) -> vec2<f32> {
    let h1 = hash(coords);
    let h2 = hash(coords + vec2<u32>(1u, 0u));
    
    return vec2<f32>(hashToFloat(h1), hashToFloat(h2));
}

fn generateGaussianNoise(coords: vec2<u32>) -> vec2<f32> {
    let uniform = generateUniformPair(coords);
    
    let u1 = uniform.x;
    let u2 = uniform.y;
    
    let u1_safe = max(u1, 1e-8);
    
    let magnitude = sqrt(-2.0 * log(u1_safe));
    let angle = 2.0 * 3.14159265359 * u2;
    
    return vec2<f32>(
        magnitude * cos(angle),
        magnitude * sin(angle)
    );
}
`;
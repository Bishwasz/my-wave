export class Scene {
    screenWidth: number; // Grid resolution N
    screenHeight: number; // Grid resolution M
    spatial_X: Float32Array; // x_n = n * Lx / N
    spatial_Y: Float32Array; // y_m = m * Ly / M
    wave_Vector_X: Float32Array; // k_x = 2πn / Lx
    wave_Vector_Y: Float32Array; // k_y = 2πm / Ly
    Lx: number; // Domain size in x (meters)
    Ly: number; // Domain size in y (meters)
    windDirection: [number, number]; // Wind direction (unit vector)
    g: number; // Gravity (m/s^2)

    constructor(
        screenWidth: number,
        screenHeight: number,
        Lx: number = 100.0, // Default domain size: 100 meters
        Ly: number = 100.0,
        windDirection: [number, number] = [1.0, 0.0] // Default wind along x-axis
    ) {
        this.screenWidth = screenWidth; // N
        this.screenHeight = screenHeight; // M
        this.Lx = Lx;
        this.Ly = Ly;
        this.windDirection = windDirection;
        this.g = 9.81; // Gravity constant

        // Initialize arrays
        this.spatial_X = new Float32Array(screenWidth * screenHeight);
        this.spatial_Y = new Float32Array(screenWidth * screenHeight);
        this.wave_Vector_X = new Float32Array(screenWidth * screenHeight);
        this.wave_Vector_Y = new Float32Array(screenWidth * screenHeight);

        // Populate spatial grid (x_n, y_m)
        for (let m = 0; m < screenHeight; m++) {
            for (let n = 0; n < screenWidth; n++) {
                const index = n + m * screenWidth;
                this.spatial_X[index] = n * Lx / screenWidth; // x_n = n * Lx / N
                this.spatial_Y[index] = m * Ly / screenHeight; // y_m = m * Ly / M
            }
        }

        // Populate wavevector grid (k_x, k_y)
        for (let m = 0; m < screenHeight; m++) {
            for (let n = 0; n < screenWidth; n++) {
                const index = n + m * screenWidth;
                // Shift indices to [-N/2, N/2-1] and [-M/2, M/2-1]
                const nShifted = n - Math.floor(screenWidth / 2);
                const mShifted = m - Math.floor(screenHeight / 2);
                this.wave_Vector_X[index] = 2 * Math.PI * nShifted / Lx; // k_x = 2πn / Lx
                this.wave_Vector_Y[index] = 2 * Math.PI * mShifted / Ly; // k_y = 2πm / Ly
            }
        }
    }
}
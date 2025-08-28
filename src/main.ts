import { PhillipsSpectrumVisualizer } from "./render.ts";

(async () => {
    const canvas = document.getElementById("gfx-main") as HTMLCanvasElement;
    if (!canvas) {
        console.error("Canvas element not found!");
        return;
    }

    const renderer = new PhillipsSpectrumVisualizer(canvas);
    renderer.initialize();


})();

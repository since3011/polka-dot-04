const videoElement = document.getElementsByClassName('input_video')[0];
const canvasElement = document.getElementsByClassName('output_canvas')[0];
const canvasCtx = canvasElement.getContext('2d');

let blackDots = [];
const DOT_RADIUS = 15;
const MAX_DOTS = 1000;

// State tracking
let wasFist = false;

class BlackDot {
    constructor(startX, startY, targetX, targetY) {
        this.x = startX;
        this.y = startY;
        this.targetX = targetX;
        this.targetY = targetY;
        this.radius = DOT_RADIUS;
        this.isMoving = true;
        this.speed = 0.2; // Interpolation speed
    }

    update() {
        if (this.isMoving) {
            this.x += (this.targetX - this.x) * this.speed;
            this.y += (this.targetY - this.y) * this.speed;

            if (Math.abs(this.x - this.targetX) < 1 && Math.abs(this.y - this.targetY) < 1) {
                this.x = this.targetX;
                this.y = this.targetY;
                this.isMoving = false;
            }
        }
    }

    draw() {
        canvasCtx.beginPath();
        canvasCtx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        canvasCtx.fillStyle = '#000000';
        canvasCtx.fill();
    }
}

function resize() {
    canvasElement.width = window.innerWidth;
    canvasElement.height = window.innerHeight;
}

window.addEventListener('resize', resize);
resize();

function isFistFunc(landmarks) {
    const fingerTips = [8, 12, 16, 20];
    const fingerPips = [6, 10, 14, 18];
    
    let curledFingers = 0;
    for (let i = 0; i < fingerTips.length; i++) {
        const tip = landmarks[fingerTips[i]];
        const pip = landmarks[fingerPips[i]];
        const wrist = landmarks[0];
        
        const distTipWrist = Math.sqrt(Math.pow(tip.x - wrist.x, 2) + Math.pow(tip.y - wrist.y, 2));
        const distPipWrist = Math.sqrt(Math.pow(pip.x - wrist.x, 2) + Math.pow(pip.y - wrist.y, 2));
        
        if (distTipWrist < distPipWrist) {
            curledFingers++;
        }
    }
    return curledFingers >= 3;
}

function isOpenFunc(landmarks) {
    const thumbTip = landmarks[4];
    const pinkyTip = landmarks[20];
    const palmSize = Math.sqrt(Math.pow(landmarks[5].x - landmarks[17].x, 2) + Math.pow(landmarks[5].y - landmarks[17].y, 2));
    const handSpan = Math.sqrt(Math.pow(thumbTip.x - pinkyTip.x, 2) + Math.pow(thumbTip.y - pinkyTip.y, 2));
    return handSpan > palmSize * 2.5;
}

function getValidRandomPos() {
    let attempts = 0;
    while (attempts < 100) {
        const rx = DOT_RADIUS + Math.random() * (canvasElement.width - DOT_RADIUS * 2);
        const ry = DOT_RADIUS + Math.random() * (canvasElement.height - DOT_RADIUS * 2);
        
        let overlap = false;
        for (let dot of blackDots) {
            const dist = Math.sqrt(Math.pow(dot.targetX - rx, 2) + Math.pow(dot.targetY - ry, 2));
            if (dist < DOT_RADIUS * 2 + 5) {
                overlap = true;
                break;
            }
        }
        
        if (!overlap) return { x: rx, y: ry };
        attempts++;
    }
    return { x: Math.random() * canvasElement.width, y: Math.random() * canvasElement.height };
}

function onResults(results) {
    canvasCtx.save();
    
    // -----------------------------------------------------------------
    // ASPECT RATIO FIX (Object-fit: Cover)
    // -----------------------------------------------------------------
    const videoWidth = results.image.width;
    const videoHeight = results.image.height;
    const canvasWidth = canvasElement.width;
    const canvasHeight = canvasElement.height;

    const videoAspect = videoWidth / videoHeight;
    const canvasAspect = canvasWidth / canvasHeight;

    let sx, sy, sw, sh;

    if (videoAspect > canvasAspect) {
        // Video is wider than canvas
        sh = videoHeight;
        sw = videoHeight * canvasAspect;
        sx = (videoWidth - sw) / 2;
        sy = 0;
    } else {
        // Video is taller than canvas
        sw = videoWidth;
        sh = videoWidth / canvasAspect;
        sx = 0;
        sy = (videoHeight - sh) / 2;
    }

    // Mirror the view
    canvasCtx.translate(canvasWidth, 0);
    canvasCtx.scale(-1, 1);

    // Draw the cropped video to fill the canvas
    canvasCtx.drawImage(results.image, sx, sy, sw, sh, 0, 0, canvasWidth, canvasHeight);
    // -----------------------------------------------------------------

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        for (const landmarks of results.multiHandLandmarks) {
            // Helper to transform normalized coordinates to "Cover" coordinates
            const transform = (p) => {
                // First, get coordinate in original video space
                const vx = p.x * videoWidth;
                const vy = p.y * videoHeight;
                // Then, map from the cropped video rect to canvas space
                const cx = ((vx - sx) / sw) * canvasWidth;
                const cy = ((vy - sy) / sh) * canvasHeight;
                return { x: cx, y: cy };
            };

            // 2. Landmark Layer: White dots
            landmarks.forEach(point => {
                const pos = transform(point);
                canvasCtx.beginPath();
                canvasCtx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
                canvasCtx.fillStyle = 'rgba(255, 255, 255, 0.5)';
                canvasCtx.fill();
            });

            // State Logic
            const isFist = isFistFunc(landmarks);
            const isOpen = isOpenFunc(landmarks);

            if (wasFist && isOpen) {
                if (blackDots.length < MAX_DOTS) {
                    const fingerTips = [4, 8, 12, 16, 20];
                    fingerTips.forEach(idx => {
                        const tip = landmarks[idx];
                        const pos = transform(tip);
                        const target = getValidRandomPos();
                        blackDots.push(new BlackDot(pos.x, pos.y, target.x, target.y));
                    });
                }
            }

            if (isFist) {
                wasFist = true;
            } else if (isOpen) {
                wasFist = false;
            }
        }
    } else {
        wasFist = false;
    }

    // 3. Particle Layer: Persistent static dots
    blackDots.forEach(dot => {
        dot.update();
        dot.draw();
    });

    canvasCtx.restore();
}

const hands = new Hands({
    locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
    }
});

hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
});

hands.onResults(onResults);

const camera = new Camera(videoElement, {
    onFrame: async () => {
        await hands.send({ image: videoElement });
    },
    width: 1280,
    height: 720
});

camera.start();

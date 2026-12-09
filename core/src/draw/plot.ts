/** Receives each pixel a drawing algorithm produces. Points may repeat or fall outside the canvas. */
export type Plot = (x: number, y: number) => void;

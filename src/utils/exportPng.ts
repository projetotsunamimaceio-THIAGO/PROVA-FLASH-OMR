import { SHEET_H, SHEET_W } from './omrGeometry';

export async function downloadOmrSheetPng(
  svgElement: SVGSVGElement,
  filename: string
): Promise<void> {
  const scale = 3; // 1776 x 2520 px (alta resolução A5 para impressão)
  const targetW = SHEET_W * scale;
  const targetH = SHEET_H * scale;

  const cloned = svgElement.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', String(targetW));
  cloned.setAttribute('height', String(targetH));
  cloned.setAttribute('viewBox', `0 0 ${SHEET_W} ${SHEET_H}`);
  cloned.removeAttribute('class');

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(cloned);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Falha ao renderizar o cartão SVG.'));
      image.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto 2D indisponível.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Falha ao gerar arquivo PNG.'));
      }, 'image/png');
    });

    const pngUrl = URL.createObjectURL(pngBlob);
    try {
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setTimeout(() => URL.revokeObjectURL(pngUrl), 2000);
    }
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as ort from 'onnxruntime-node';
import sharp from 'sharp';

/** EfficientNet-B0 recognises objects, not safety categories. It only asks a human to review. */
export type ImageLabel = { label: string; score: number };
export type ImageInspection = { model: 'Kalray/efficientnet-b0'; labels: ImageLabel[]; adminReview: boolean; note: string };
const modelId = 'Kalray/efficientnet-b0';
const cacheDirectory = join(process.cwd(), 'private', 'models');
const modelPath = join(cacheDirectory, 'efficientnet-b0.onnx');
const labelsPath = join(cacheDirectory, 'efficientnet-imagenet-labels.json');
const modelUrl = 'https://huggingface.co/Kalray/efficientnet-b0/resolve/main/efficientNet-b0.onnx';
const labelsUrl = 'https://huggingface.co/maazie/EfficientNetB0/resolve/main/config.json';
const reviewWords = /(?:rifle|revolver|pistol|weapon|knife|cleaver|assault|firearm|tank)/i;
let session: Promise<ort.InferenceSession> | undefined;
let labels: Promise<string[]> | undefined;

async function cachedFile(path: string, url: string): Promise<Buffer> {
  try { return await readFile(path); } catch {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Модель файлы жүктелмеді (${response.status}).`);
    const data = Buffer.from(await response.arrayBuffer());
    if (!data.length) throw new Error('Модель файлы бос.');
    await mkdir(cacheDirectory, { recursive: true });
    await writeFile(path, data, { mode: 0o600 });
    return data;
  }
}
async function modelSession() { session ??= cachedFile(modelPath, modelUrl).then(data => ort.InferenceSession.create(data)); return session; }
async function imagenetLabels() {
  labels ??= (async () => {
    const json = JSON.parse((await cachedFile(labelsPath, labelsUrl)).toString('utf8')) as { id2label?: Record<string, string> };
    return Array.from({ length: 1000 }, (_, index) => json.id2label?.[String(index)] ?? `ImageNet class #${index}`);
  })();
  return labels;
}
function softmax(values: Float32Array): Float64Array {
  const maximum = Math.max(...values); const exponents = Float64Array.from(values, value => Math.exp(value - maximum));
  const total = exponents.reduce((sum, value) => sum + value, 0); return Float64Array.from(exponents, value => value / total);
}
export function assessEfficientNetLabels(labels: readonly ImageLabel[]): ImageInspection {
  const top = labels.filter(label => typeof label.label === 'string' && Number.isFinite(label.score)).slice(0, 3)
    .map(label => ({ label: label.label.slice(0, 120), score: Math.max(0, Math.min(1, label.score)) }));
  const adminReview = top.some(label => reviewWords.test(label.label));
  return { model: modelId, labels: top, adminReview, note: adminReview ? 'Суретте қауіпті зат болуы мүмкін. Әкімші қолмен тексеруі керек.' : 'Бұл — жалпы объект тану нәтижесі; сурет автоматты түрде жарияланды не өшірілді деп саналмайды.' };
}
function imageBytes(image: string): Buffer {
  const match = /^data:image\/(?:png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(image);
  if (!match) throw new Error('Сурет деректері жарамсыз.'); return Buffer.from(match[1], 'base64');
}
/** Downloads public EfficientNet-B0 ONNX weights once, then reuses the local cache. */
export async function inspectImageWithEfficientNet(image: string): Promise<ImageInspection> {
  const raw = await sharp(imageBytes(image)).resize(224, 224, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const pixels = new Float32Array(3 * 224 * 224);
  for (let y = 0; y < 224; y++) for (let x = 0; x < 224; x++) for (let channel = 0; channel < 3; channel++) pixels[channel * 224 * 224 + y * 224 + x] = raw[(y * 224 + x) * 3 + channel] / 255;
  const output = await (await modelSession()).run({ images: new ort.Tensor('float32', pixels, [1, 3, 224, 224]) });
  const values = output.output?.data;
  if (!(values instanceof Float32Array) || values.length !== 1000) throw new Error('EfficientNet жауабының пішімі қате.');
  const probabilities = softmax(values), names = await imagenetLabels();
  const top = [...probabilities.keys()].sort((a, b) => probabilities[b] - probabilities[a]).slice(0, 3).map(index => ({ label: names[index], score: probabilities[index] }));
  return assessEfficientNetLabels(top);
}

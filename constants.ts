
import { AspectRatio, VideoMode, ImageResolution, CameraType, ShotType } from './types';

// Primary Analysis Model (High Intelligence)
export const GEMINI_MODEL_ANALYSIS = 'gemini-3-pro-preview';
// Fallback Analysis Model (High Speed & Stability) - Used when Pro is overloaded
export const GEMINI_MODEL_ANALYSIS_FALLBACK = 'gemini-2.5-flash';

// Models for Image Generation
export const GEMINI_MODEL_BANANA = 'gemini-2.5-flash-image';
export const GEMINI_MODEL_BANANA_PRO = 'gemini-3-pro-image-preview';

// TTS Model (Gemini 3 equivalent/compatible tts preview)
export const GEMINI_MODEL_TTS = 'gemini-2.5-flash-preview-tts';

export const IMAGE_MODELS = [
  { value: GEMINI_MODEL_BANANA, label: 'Banana (基础版 - 极速稳定)' },
  { value: GEMINI_MODEL_BANANA_PRO, label: 'Banana Pro (专业版 - 4K画质)' },
];

export const ASPECT_RATIOS = [
  { value: AspectRatio.Ratio_9_16, label: '9:16 (竖屏通用)' },
  { value: AspectRatio.Ratio_16_9, label: '16:9 (横屏通用)' },
  { value: AspectRatio.Ratio_1_1, label: '1:1 (正方形)' },
  { value: AspectRatio.Ratio_3_4, label: '3:4 (肖像)' },
  { value: AspectRatio.Ratio_4_3, label: '4:3 (传统)' },
];

export const IMAGE_RESOLUTIONS = [
  { value: ImageResolution.Res_1K, label: '1K (标准)' },
  { value: ImageResolution.Res_2K, label: '2K (高清 - 推荐)' },
  { value: ImageResolution.Res_4K, label: '4K (超清)' },
];

export const VIDEO_MODES = [
  { value: VideoMode.Standard, label: '首帧图 (仅生成首图)' },
  { value: VideoMode.StartEnd, label: '连贯模式 (首图+尾图)' },
  { value: VideoMode.Intermediate, label: '运镜控制模式 (首图+草稿+尾图)' },
];

export const CAMERA_OPTIONS = [
  { value: CameraType.Smartphone, label: 'iPhone 15 Pro Max (真实感)' },
  { value: CameraType.ProCamera, label: 'Sony A7S III (高清电影感)' },
  { value: CameraType.Film, label: '16mm 胶片 (复古质感)' },
  { value: CameraType.GoPro, label: 'GoPro (广角运动)' },
];

export const SHOT_OPTIONS = [
  { value: ShotType.Dynamic, label: '混合运镜 (智能推荐)' },
  { value: ShotType.POV, label: '第一人称 (POV)' },
  { value: ShotType.Fixed, label: '固定机位 (三脚架)' },
  { value: ShotType.Handheld, label: '手持跟拍 (生活感)' },
];

export const VOICE_OPTIONS = ['Kore', 'Fenrir', 'Puck', 'Charon', 'Zephyr'];

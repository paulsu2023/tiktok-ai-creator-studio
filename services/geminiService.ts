
import { GoogleGenAI, Type, Modality, GenerateContentResponse, SafetySetting, HarmCategory, HarmBlockThreshold } from "@google/genai";
import { GEMINI_MODEL_ANALYSIS, GEMINI_MODEL_ANALYSIS_FALLBACK, GEMINI_MODEL_BANANA_PRO, GEMINI_MODEL_TTS, VOICE_OPTIONS } from "../constants";
import { ProductData, AspectRatio, ImageResolution, SceneDraft, AppState } from "../types";
import { SIZE_CHART_RULES } from "../sizeChart";

// Runtime API Key store — set by the user via the settings modal
let _runtimeApiKey: string = '';

export const setGlobalApiKey = (key: string) => {
  _runtimeApiKey = key;
};

export const getGlobalApiKey = (): string => _runtimeApiKey;

const getClient = async (_modelName?: string): Promise<GoogleGenAI> => {
  // Priority 1: Runtime key set by user via UI (localStorage-backed)
  if (_runtimeApiKey) {
    return new GoogleGenAI({ apiKey: _runtimeApiKey });
  }

  // Priority 2: Build-time env variable (for self-hosted Vercel deployments)
  const envKey = import.meta.env.VITE_GEMINI_API_KEY || import.meta.env.VITE_CUSTOM_API_KEY;
  if (envKey) {
    return new GoogleGenAI({ apiKey: envKey });
  }

  // Priority 3: AI Studio hosted environment (window.aistudio)
  // @ts-ignore
  if (typeof window !== 'undefined' && window.aistudio) {
    // @ts-ignore
    const hasKey = await window.aistudio.hasSelectedApiKey?.();
    if (!hasKey) {
      // @ts-ignore
      await window.aistudio.openSelectKey?.();
      throw new Error("请在弹出的对话框中选择 API Key，然后再次点击生成。");
    }
    return new GoogleGenAI({ apiKey: (process.env.API_KEY || process.env.GEMINI_API_KEY) as string });
  }

  throw new Error("未设置 API Key。请点击右上角的 🔑 按钮，输入您的 Google API Key 后再使用。");
};

const MAX_RETRIES = 2; // Reduced retries to fail faster and trigger fallback
const INITIAL_RETRY_DELAY = 1500;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function withRetry<T>(operation: () => Promise<T>, retries = MAX_RETRIES, delay = INITIAL_RETRY_DELAY): Promise<T> {
  try {
    return await operation();
  } catch (error: any) {
    const isOverloaded = error.message?.includes('overloaded') || error.status === 503 || error.code === 503;
    const isInternalError = error.status === 500 || error.code === 500;
    const isRateLimit = error.status === 429 || error.code === 429;

    // Log warning
    if (isOverloaded) console.warn("Model overloaded, retrying...", retries);

    if (retries > 0 && (isOverloaded || isInternalError || isRateLimit)) {
      await sleep(delay);
      return withRetry(operation, retries - 1, delay * 2);
    }
    throw error;
  }
}

const pcmToWav = (base64PCM: string, sampleRate: number = 24000): string => {
  const binaryString = atob(base64PCM);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const wavHeader = new ArrayBuffer(44);
  const view = new DataView(wavHeader);
  const writeString = (view: DataView, offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
  };
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + len, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, len, true);
  const headerBytes = new Uint8Array(wavHeader);
  const wavBytes = new Uint8Array(headerBytes.length + bytes.length);
  wavBytes.set(headerBytes);
  wavBytes.set(bytes, headerBytes.length);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < wavBytes.length; i += chunkSize) {
    const chunk = wavBytes.subarray(i, i + chunkSize);
    for (let j = 0; j < chunk.length; j++) binary += String.fromCharCode(chunk[j]);
  }
  return btoa(binary);
};

// Template for the strict JSON format required for prompts (V4.0)
const VEO_MANIFEST_TEMPLATE = `
{
  "veo_production_manifest": {
    "version": "4.0",
    "shot_summary": "<Short summary of the shot in English>",
    "description": "The ultimate industrial-grade production manifest. V4.0.",
    "global_settings": {
      "input_assets": {
        "reference_image": "Start Frame"
      },
      "output_specifications": {
        "resolution": "1080p",
        "aspect_ratio_lock": {
          "enabled": true,
          "comment": "Forces all elements and actions to respect the intended aspect ratio."
        },
        "color_space": "Rec. 2020",
        "dynamic_range": "HDR"
      },
      "rendering_pipeline": {
        "engine": "Physically-Based Rendering (PBR)",
        "light_transport": "Path Tracing",
        "shadow_quality": "High-resolution shadow maps"
      }
    },
    "director_mandates": {
      "positive_mandates": [
        "The video MUST start with the provided start frame.",
        "Maintenance of texture, lighting, and resolution from the start frame is critical at 0s, 2s, 4s, and 6s.",
        "[Add specific visual mandates based on input]"
      ],
      "negative_mandates": [
        "NO smooth or stable camera motion if action is chaotic.",
        "NO morphing of character features.",
        "NO lowering of resolution or quality.",
        "NO mirrors, NO shooting into a mirror, NO selfies in mirror, NO phone visible in hand."
      ]
    },
    "aesthetic_filter": {
      "name": "Social Media UGC Realism",
      "visual_mandates": {
        "lighting_style": "Front-facing Ring Light / Natural",
        "atmosphere": "High Energy, Immediate, Authentic",
        "style_description": "User Generated Content (UGC) style, TikTok/Reels aesthetic",
        "color_palette": "Matches start frame, realistic skin tones"
      },
      "performance_mandates": {
          "mood": "Shocked, Excited, Urgent",
          "physics_engine": "Hyper-realistic"
      }
    },
    "timeline_script": [
      {
        "time_start": "0.0s",
        "time_end": "8.0s",
        "description": "<Full scene description in English>",
        "elements": {
          "visuals": {
            "subject_action": "<Translated Action in English>",
            "background_action": "<Background details in English>",
            "consistency_check": "At 0s, 2s, 4s, 6s: Ensure absolute consistency in lighting, resolution, and character appearance with the start frame. Do not lower resolution."
          },
          "camera": {
            "shot_composition": { "shot_type": "<e.g. Wide, Close-up>", "angle": "<Angle>" },
            "camera_movement": {
              "primary_movement": "<Translated Camera Move>",
              "movement_description": "<Elaborate on camera intent>",
              "speed": "<e.g. Slow, Fast>"
            }
          },
          "audio_scape": {
            "dialogue": { "transcript": "<English Dialogue>" },
            "sfx": ["<Sound effects>"],
            "ambient": "<Ambient sounds>"
          },
          "overlays_and_graphics": []
        }
      }
    ]
  }
}
`;

// Helper to make the API Call
const callAnalyzeAPI = async (client: GoogleGenAI, model: string, parts: any[], config: any) => {
  return await withRetry<GenerateContentResponse>(() => client.models.generateContent({
    model: model,
    contents: { parts },
    config: config
  }));
}

export const analyzeProduct = async (
  product: ProductData,
  sceneCount: number,
  settings?: AppState['settings']
): Promise<any> => {
  const client = await getClient(GEMINI_MODEL_ANALYSIS);
  const assignedVoice = VOICE_OPTIONS[Math.floor(Math.random() * VOICE_OPTIONS.length)];

  const systemInstruction = `
Role: **Hyper-Realism Video Reconstruction Director (Powered by Gemini)**.

## 🛑 CORE PROTOCOLS (ABSOLUTE LAWS)

### 1. VIDEO DECOMPOSITION & RECONSTRUCTION (8-SECOND RULE)
IF a reference video is provided, you MUST perform a deep frame-by-frame analysis:
- **Duration Detection**: Measure the total duration of the provided video.
- **8-Second Partitioning**: Veo model generates video in 8-second blocks. 
- **Auto-Scene Calculation**: If the video is 42s, you MUST plan exactly 6 scenes (42/8 = 5.25, rounded up).
- **Detail Mapping**: Each scene (0-8s, 8-16s, etc.) must describe the EXACT visual composition, lighting, and camera work of that specific time window in the original video.
- **Substitution**: Keep the action and camera flow, but replace all product and model elements with the provided assets.

### 2. AESTHETICS & BRANDING
- **Environment**: ALWAYS "Clean aesthetic home", "Tidy room", "Tasteful decor" or "Real outdoor environment". 
- **STRICTLY BAN**: "Messy room", "Dirty background", "Trash", "Clutter". This is for premium Amazon/TikTok sellers.
- **NO MIRRORS**: Do NOT generate scenes where the character is looking into a mirror or filming themselves in a mirror. The camera should be a third-person observer or a direct POV, not a reflection.
- **NO VISIBLE PHONES**: The model should NOT be holding a phone to film themselves.

### 3. VISUAL ANCHORING
- **Scene 1 Master**: The face, hair, and outfit in Scene 1 must be the blueprint for every other scene to ensure character consistency.

### 4. LANGUAGE & FORMAT PROTOCOLS (STRICT)
- **visual**: Description of the scene content. MUST be in **Simplified Chinese (简体中文)** for the user UI.
- **action**: Character movement and interaction. MUST be in **Simplified Chinese (简体中文)**.
- **camera**: Camera movement and angle. MUST be in **Simplified Chinese (简体中文)**.
- **dialogue**: Spoken lines in **English**.
- **dialogue_cn**: Meaning of dialogue in **Chinese**.
- **imagePrompt**: THE FINAL GENERATION PROMPT. 
  - **MANDATE**: You are an Elite Video Prompt Engineer.
  - **FORMAT**: This field MUST be a **valid JSON string** following the "veo_production_manifest" schema below.
  - **CRITICAL**: Do NOT output a simple sentence. Return the FULL JSON structure as a string.
  - **CONTENT**: Fill the schema with specific details of this scene (English).
  - Do NOT wrap it in markdown code blocks, just return the raw stringified JSON.
  
  Template to use:
  ${VEO_MANIFEST_TEMPLATE}

${SIZE_CHART_RULES}

## Output Requirements
Strict JSON structure. If video is present, do not respect the user's manual 'sceneCount' - instead, override it with the duration-based calculation (8s per scene).
`;

  const parts: any[] = [];
  product.images.forEach(data => parts.push({ inlineData: { mimeType: 'image/jpeg', data } }));
  product.modelImages.forEach(data => parts.push({ inlineData: { mimeType: 'image/jpeg', data } }));
  product.backgroundImages.forEach(data => parts.push({ inlineData: { mimeType: 'image/jpeg', data } }));

  if (product.referenceVideo) {
    parts.push({
      inlineData: {
        mimeType: product.referenceVideo.mimeType,
        data: product.referenceVideo.data
      }
    });
  }

  let promptText = product.referenceVideo
    ? `[DECONSTRUCTION]: 分析上传视频的逐帧内容。计算总时长，并按照每8秒一个分镜的标准，规划完整的复刻脚本。确保动作连贯，视觉统一。\n\n**CRITICAL INSTRUCTION**: The 'imagePrompt' field for EVERY SCENE must be a valid stringified JSON object following the 'veo_production_manifest' format. Do NOT use simple text descriptions.`
    : `请根据产品素材生成包含 ${sceneCount} 个分镜的爆款脚本。\n\n**CRITICAL INSTRUCTION**: The 'imagePrompt' field for EVERY SCENE must be a valid stringified JSON object following the 'veo_production_manifest' format. Do NOT use simple text descriptions.`;

  parts.push({ text: promptText });

  const commonConfig = {
    systemInstruction,
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        productType: { type: Type.STRING },
        sellingPoints: { type: Type.STRING },
        targetAudience: { type: Type.STRING },
        hook: { type: Type.STRING },
        painPoints: { type: Type.STRING },
        strategy: { type: Type.STRING },
        assignedVoice: { type: Type.STRING },
        detectedDuration: { type: Type.NUMBER, description: "检测到的视频时长(秒)" },
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              visual: { type: Type.STRING },
              action: { type: Type.STRING },
              camera: { type: Type.STRING },
              dialogue: { type: Type.STRING },
              dialogue_cn: { type: Type.STRING },
              imagePrompt: { type: Type.STRING, description: "Must be a stringified JSON object of 'veo_production_manifest'" }
            },
            required: ["id", "visual", "action", "camera", "dialogue", "dialogue_cn", "imagePrompt"]
          }
        }
      },
      required: ["productType", "sellingPoints", "targetAudience", "hook", "painPoints", "strategy", "assignedVoice", "scenes"]
    }
  };

  let response;

  // ATTEMPT 1: Try Gemini 3 Pro (Primary)
  try {
    console.log("Attempting analysis with Primary Model:", GEMINI_MODEL_ANALYSIS);
    response = await callAnalyzeAPI(client, GEMINI_MODEL_ANALYSIS, parts, commonConfig);
  } catch (error: any) {
    // IF OVERLOADED (503) -> ATTEMPT 2: Fallback to Gemini 2.5 Flash
    const isOverloaded = error.message?.includes('overloaded') || error.status === 503 || error.code === 503;

    if (isOverloaded) {
      console.warn("Primary model overloaded. Falling back to Gemini 2.5 Flash.");
      try {
        // Add a small hint to Flash to ensure it follows the complex schema
        parts.push({ text: " IMPORTANT: Please strictly follow the JSON schema provided." });
        response = await callAnalyzeAPI(client, GEMINI_MODEL_ANALYSIS_FALLBACK, parts, commonConfig);
      } catch (fallbackError) {
        console.error("Fallback model also failed:", fallbackError);
        throw new Error("服务器当前极度繁忙 (503). 建议稍后重试或刷新页面。");
      }
    } else {
      throw error;
    }
  }

  let jsonText = response?.text || '{}';
  jsonText = jsonText.replace(/```json\s*/g, '').replace(/```/g, '').trim();
  const result = JSON.parse(jsonText);
  result.assignedVoice = assignedVoice;
  return result;
};

export const generateImage = async (
  prompt: string,
  aspectRatio: AspectRatio,
  resolution: ImageResolution,
  referenceImages: string[] = [],
  model: string = GEMINI_MODEL_BANANA_PRO
): Promise<string> => {
  const client = await getClient(model);

  let enhancedPrompt = prompt;

  const isManifest = prompt.includes("veo_production_manifest");

  if (!isManifest) {
    const realismInject = ", raw candid photo, shot on iPhone, authentic amateur footage, clean aesthetic home background, premium interior, skin texture, visible pores, film grain";
    if (!enhancedPrompt.toLowerCase().includes('raw')) enhancedPrompt += realismInject;

    if (referenceImages.length > 0 && !enhancedPrompt.includes("STRICT CONSISTENCY") && !enhancedPrompt.includes("CRITICAL INSTRUCTION")) {
      enhancedPrompt = `STRICT VISUAL CONSISTENCY: Follow the person's face, features, and the environment EXACTLY as shown in the provided reference images. ` + enhancedPrompt;
    }

    enhancedPrompt += " --no messy, clutter, dirty, trash, illustration, 3d render, plastic skin, smooth skin, airbrushed, cartoon, morphed face, bad hands, mirror, selfie, reflection in mirror, holding phone, camera in mirror";
  } else {
    if (referenceImages.length > 0) {
      enhancedPrompt = `STRICT VISUAL CONSISTENCY INSTRUCTION: Follow the person's face, features, and the environment EXACTLY as shown in the provided reference images.\n\n` + enhancedPrompt;
    }
  }

  const parts: any[] = [];
  referenceImages.forEach(data => parts.push({ inlineData: { mimeType: 'image/jpeg', data } }));
  parts.push({ text: enhancedPrompt });

  const imageConfig: any = { aspectRatio: aspectRatio as any };

  if (model === GEMINI_MODEL_BANANA_PRO) {
    imageConfig.imageSize = resolution as any;
  }

  try {
    const response = await withRetry<GenerateContentResponse>(() => client.models.generateContent({
      model: model,
      contents: { parts },
      config: {
        imageConfig: imageConfig
      }
    }));
    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) return part.inlineData.data;
    }
    throw new Error("No image data returned");
  } catch (error: any) {
    const isOverloaded = error.message?.includes('overloaded') || error.status === 503 || error.code === 503;
    if (isOverloaded) {
      if (model === GEMINI_MODEL_BANANA_PRO) {
        throw new Error(`Banana Pro 模型当前拥堵 (503)。请稍后重试。详细错误: ${error.message}`);
      } else {
        throw new Error(`Google 生成服务繁忙，请稍等 1 分钟后重试。详细错误: ${error.message}`);
      }
    }
    throw new Error(`图片生成失败，请检查输入或切换模型。详细错误: ${error.message}`);
  }
};

export const generateSpeech = async (text: string, voiceName: string = 'Kore'): Promise<string> => {
  const client = await getClient(GEMINI_MODEL_TTS);
  try {
    const response = await withRetry<GenerateContentResponse>(() => client.models.generateContent({
      model: GEMINI_MODEL_TTS,
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE_OPTIONS.includes(voiceName) ? voiceName : 'Kore' } } }
      }
    }));
    const base64PCM = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64PCM) throw new Error("No audio data");
    return pcmToWav(base64PCM);
  } catch (error: any) {
    throw new Error("TTS 服务繁忙，请稍后重试。");
  }
};

export const generateVeoPrompt = async (scene: SceneDraft): Promise<string> => {
  const modelToUse = GEMINI_MODEL_ANALYSIS_FALLBACK;
  const client = await getClient(modelToUse);

  const response = await withRetry<GenerateContentResponse>(() => client.models.generateContent({
    model: modelToUse,
    contents: {
      parts: [{
        text: `Scene Details:\nVisual (CN): ${scene.visual}\nAction (CN): ${scene.action}\nCamera (CN): ${scene.camera}\nDialogue (EN): ${scene.dialogue}\n\nTask: Convert this scene into the 'veo_production_manifest' JSON format.`
      }]
    },
    config: {
      systemInstruction: `You are an elite Video Prompt Engineer for the advanced 'Veo Production Manifest V4.0'.
  
Your Task:
Convert the user's Scene Details (Visual, Action, Camera, Dialogue) from Chinese/English into a STRICT JSON format called "veo_production_manifest".

RULES:
1. **Output Format**: Pure JSON only. No Markdown. No Explanations.
2. **Language**: ALL content inside the JSON must be **ENGLISH**. Translate any Chinese inputs accurately.
3. **Mandatory Consistency Check**: You MUST strictly enforce consistency with the "Start Frame".
   - In 'director_mandates', add a mandate: "The video MUST start with the provided start frame. Maintenance of texture, lighting, and resolution from the start frame is critical."
   - In 'timeline_script' -> 'elements' -> 'visuals', you MUST add a "consistency_check" field.
   - **CRITICAL**: The 'consistency_check' field MUST explicitly state: "At 0s, 2s, 4s, 6s: Ensure absolute consistency in lighting, resolution, and character appearance with the start frame. Do not lower resolution."
4. **Structure**: Follow the exact schema below.

SCHEMA TEMPLATE:
${VEO_MANIFEST_TEMPLATE}
`
    }
  }));
  let text = response.text?.trim() || '';
  text = text.replace(/```json\s*/g, '').replace(/```/g, '').trim();
  return text;
};

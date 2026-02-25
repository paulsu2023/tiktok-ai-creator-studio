
import React, { useState, useRef } from 'react';
import { Play, Image as ImageIcon, Wand2, Copy, ChevronDown, ChevronUp, RefreshCw, ArrowRight, Maximize2, Mic, Pause, Download, Edit3, X, Check, FileJson, Type, Sparkles, PauseCircle } from 'lucide-react';
import { StoryboardScene, VideoMode, AspectRatio, GeneratedAsset, ImageResolution } from '../types';
import { generateImage, generateSpeech, generateVeoPrompt } from '../services/geminiService';
import { AnalysisLoader } from './AnalysisLoader';

interface Props {
  scenes: StoryboardScene[];
  videoMode: VideoMode;
  aspectRatio: AspectRatio;
  resolution: ImageResolution;
  imageModel: string; // New Prop
  productImages: string[];
  modelImages: string[];
  backgroundImages: string[];
  assignedVoice: string;
  onUpdateScene: (id: string, updates: Partial<StoryboardScene>) => void;
  onPreview: (url: string, type: 'image' | 'audio') => void;
}

export const Storyboard: React.FC<Props> = ({ 
    scenes, videoMode, aspectRatio, resolution, imageModel, productImages, modelImages, backgroundImages, assignedVoice,
    onUpdateScene, onPreview
}) => {
  const [expandedScene, setExpandedScene] = useState<string | null>(scenes[0]?.id || null);
  const [showPromptId, setShowPromptId] = useState<string | null>(scenes[0]?.id || null);
  const [editPromptData, setEditPromptData] = useState<{sceneId: string, type: 'start' | 'middle' | 'end', prompt: string} | null>(null);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  
  // Ref to control the pause/stop mechanism in the loop
  const stopGenerationRef = useRef(false);

  const toggleExpand = (id: string) => {
    setExpandedScene(expandedScene === id ? null : id);
  };

  // ONE-CLICK GENERATE ALL SCENES (SEQUENTIAL FOR CONSISTENCY)
  // Supports Pause/Resume
  const handleGenerateAll = async () => {
      // IF RUNNING -> STOP
      if (isGeneratingAll) {
          stopGenerationRef.current = true;
          return;
      }

      // IF STOPPED -> START (Resume)
      setIsGeneratingAll(true);
      stopGenerationRef.current = false;
      
      try {
          // Process scenes one by one to ensure the "Source of Truth" (Scene 1) 
          // is available for subsequent scenes.
          for (let i = 0; i < scenes.length; i++) {
              // CHECK STOP SIGNAL
              if (stopGenerationRef.current) break;

              const scene = scenes[i];
              
              // Optimization: Check if this scene actually needs work before expanding/processing
              // This effectively implements "Resume" logic by skipping completed scenes
              const needsStart = !scene.startImage?.data;
              const needsMiddle = videoMode === VideoMode.Intermediate && !scene.middleImage?.data;
              const needsEnd = (videoMode === VideoMode.StartEnd || videoMode === VideoMode.Intermediate) && !scene.endImage?.data;

              if (needsStart || needsMiddle || needsEnd) {
                  setExpandedScene(scene.id); // Focus on current scene
                  await handleBatchGenerate(scene);
              }
              
              // REMOVED: Automatic Audio Generation
              // Audio must now be manually triggered per user request.
          }
      } catch (error) {
          console.error("Batch generation failed", error);
      } finally {
          setIsGeneratingAll(false);
          stopGenerationRef.current = false;
      }
  };

  const handleBatchGenerate = async (scene: StoryboardScene) => {
      // 1. Ensure Start Image exists first (Source of Truth for consistency)
      let startImageData = scene.startImage?.data;
      if (!startImageData) {
           startImageData = await handleGenerateImage(scene, 'start');
      }

      if (!startImageData && (videoMode === VideoMode.StartEnd || videoMode === VideoMode.Intermediate)) {
          return; 
      }

      const promises = [];
      if (videoMode === VideoMode.Intermediate && !scene.middleImage) {
           promises.push(handleGenerateImage(scene, 'middle', undefined, startImageData));
      }
      if ((videoMode === VideoMode.StartEnd || videoMode === VideoMode.Intermediate) && !scene.endImage) {
          promises.push(handleGenerateImage(scene, 'end', undefined, startImageData));
      }
      
      await Promise.all(promises);
  };

  const handleGenerateImage = async (
    scene: StoryboardScene, 
    type: 'start' | 'end' | 'middle', 
    customPrompt?: string,
    overrideStartImageData?: string
  ): Promise<string | undefined> => {
    const loadingUpdate = {
        isGeneratingStart: type === 'start' ? true : scene.isGeneratingStart,
        isGeneratingMiddle: type === 'middle' ? true : scene.isGeneratingMiddle,
        isGeneratingEnd: type === 'end' ? true : scene.isGeneratingEnd,
        error: undefined
    };
    onUpdateScene(scene.id, loadingUpdate);

    try {
      let prompt = customPrompt || scene.imagePrompt;
      let referencePool: string[] = [];

      // --- VISUAL ANCHOR LOGIC ---
      // PRIORITY 1: Scene 1 Result (The Visual Truth)
      // If this is NOT the first scene, we MUST use the FIRST scene's generated image as the ultimate visual anchor.
      const currentSceneIndex = scenes.findIndex(s => s.id === scene.id);
      const firstScene = scenes[0];
      const hasAnchor = currentSceneIndex > 0 && firstScene.startImage?.data;
      
      if (hasAnchor) {
          // Add Scene 1 Generated Image as REFERENCE #1
          referencePool.push(firstScene.startImage!.data!);
          prompt += " [CRITICAL INSTRUCTION: The FIRST reference image provided is the MASTER SHOT. You MUST perfectly replicate this specific person (facial features, hair, body type, clothing) and the specific background environment. This is a sequence; consistency with Reference Image 1 is mandatory.]";
      }

      // PRIORITY 2: Original User Uploads (Model / Product)
      // We combine the generated anchor with original user inputs to maintain fidelity.
      
      // Add Product (Reference #2)
      if (productImages && productImages.length > 0) {
          referencePool.push(productImages[0]);
          prompt += " [Reference 2 is the PRODUCT. Ensure the product looks exactly like this.]";
      }

      // Add Model (Reference #3)
      if (modelImages && modelImages.length > 0) {
          // If we have space (max 3 usually safe, gemini can handle more but let's keep it focused)
          if (referencePool.length < 3) {
              referencePool.push(modelImages[0]);
              prompt += " [Reference 3 is the ORIGINAL MODEL source. Use this for high-fidelity facial details.]";
          }
      } else if (!hasAnchor && currentSceneIndex > 0) {
          // If no custom model AND no Scene 1 anchor (unlikely if sequential), try previous scene end
          const prevScene = scenes[currentSceneIndex - 1];
          const prevRef = prevScene.endImage?.data || prevScene.startImage?.data;
          if (prevRef) {
               if (referencePool.length < 3) referencePool.push(prevRef);
          }
      }

      // --- Consistency overrides for Internal Scene Flow (Middle/End) ---
      if (type === 'middle') {
        prompt += ` (Technical storyboard sketch. Monochrome line art. Match person from reference.)`;
        const startImg = overrideStartImageData || scene.startImage?.data;
        // If we are generating middle, the Start Image of THIS scene is the most immediate reference
        if (startImg) {
             // Prepend or Append? For middle frame, start frame is key.
             // We insert it at the front if not present, but we might have full refs already.
             // Strategy: Force Start Image as Ref 1 for middle generation
             referencePool = [startImg, ...referencePool].slice(0, 3);
        }
      } 
      else if (type === 'end') {
          prompt += " (Final frame of action. MUST maintain absolute background and character consistency with the Start frame.)";
          const startImg = overrideStartImageData || scene.startImage?.data;
          if (startImg) {
              // For end frame, Start Frame of THIS scene is key, plus Scene 1 Anchor if exists
              // We want: [StartFrameOfThisScene, Scene1Anchor, Product]
              const newPool = [startImg];
              if (hasAnchor && startImg !== firstScene.startImage!.data) {
                  newPool.push(firstScene.startImage!.data!);
              }
              if (productImages.length > 0) newPool.push(productImages[0]);
              referencePool = newPool;
          }
      }

      // Final prompt cleanup and call
      const base64 = await generateImage(prompt, aspectRatio, resolution, referencePool, imageModel);
      
      const asset: GeneratedAsset = {
        type: 'image',
        url: `data:image/jpeg;base64,${base64}`,
        mimeType: 'image/jpeg',
        data: base64
      };

      if (type === 'start') onUpdateScene(scene.id, { startImage: asset });
      else if (type === 'end') onUpdateScene(scene.id, { endImage: asset });
      else if (type === 'middle') onUpdateScene(scene.id, { middleImage: asset });

      return base64;

    } catch (e) {
      onUpdateScene(scene.id, { error: `生成失败: ${(e as Error).message}` });
      return undefined;
    } finally {
       const finalUpdate: any = {};
       if(type === 'start') finalUpdate.isGeneratingStart = false;
       if(type === 'middle') finalUpdate.isGeneratingMiddle = false;
       if(type === 'end') finalUpdate.isGeneratingEnd = false;
       onUpdateScene(scene.id, finalUpdate);
    }
  };

  const handleGenerateAudio = async (scene: StoryboardScene) => {
    if (!scene.dialogue) return;
    onUpdateScene(scene.id, { isGeneratingAudio: true, error: undefined });
    try {
        const base64 = await generateSpeech(scene.dialogue, assignedVoice);
        const asset: GeneratedAsset = {
            type: 'audio',
            url: `data:audio/wav;base64,${base64}`,
            mimeType: 'audio/wav',
            data: base64
        };
        onUpdateScene(scene.id, { audio: asset });
    } catch (e) {
        onUpdateScene(scene.id, { error: `语音失败: ${(e as Error).message}` });
    } finally {
        onUpdateScene(scene.id, { isGeneratingAudio: false });
    }
  };

  const updatePrompt = (id: string, value: string) => {
      onUpdateScene(id, { imagePrompt: value });
  }

  const handleRegeneratePrompt = async (scene: StoryboardScene) => {
      onUpdateScene(scene.id, { isUpdatingPrompt: true });
      try {
          const newPrompt = await generateVeoPrompt(scene);
          onUpdateScene(scene.id, { imagePrompt: newPrompt });
      } catch (e) {
          onUpdateScene(scene.id, { error: `提示词更新失败: ${(e as Error).message}` });
      } finally {
          onUpdateScene(scene.id, { isUpdatingPrompt: false });
      }
  }

  const openEditDialog = (scene: StoryboardScene, type: 'start' | 'middle' | 'end') => {
      setEditPromptData({
          sceneId: scene.id,
          type,
          prompt: scene.imagePrompt
      });
  };

  const handleRegenerateConfirm = () => {
      if (!editPromptData) return;
      const scene = scenes.find(s => s.id === editPromptData.sceneId);
      if (scene) {
          handleGenerateImage(scene, editPromptData.type, editPromptData.prompt);
      }
      setEditPromptData(null);
  };

  return (
    <div className="space-y-6 relative">
       {/* Prompt Edit Modal */}
       {editPromptData && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 w-full max-w-lg shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
                <div className="flex justify-between items-center">
                    <h3 className="text-lg font-bold text-white">修改提示词并重新生成</h3>
                    <button onClick={() => setEditPromptData(null)} className="text-slate-500 hover:text-white"><X size={20} /></button>
                </div>
                <div>
                    <label className="text-xs text-brand-400 font-bold uppercase mb-2 block">AI 提示词 (Prompt)</label>
                    <textarea 
                        value={editPromptData.prompt} 
                        onChange={(e) => setEditPromptData(prev => prev ? ({...prev, prompt: e.target.value}) : null)}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-3 text-sm text-slate-200 focus:border-brand-500 outline-none h-40 font-mono"
                    />
                </div>
                <div className="flex justify-end gap-3">
                    <button onClick={() => setEditPromptData(null)} className="px-4 py-2 rounded bg-slate-800 text-slate-300 hover:bg-slate-700">取消</button>
                    <button onClick={handleRegenerateConfirm} className="px-4 py-2 rounded bg-brand-600 text-white hover:bg-brand-500 flex items-center gap-2">
                        <Check size={16} /> 确认生成
                    </button>
                </div>
            </div>
        </div>
       )}

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-4 mb-2 sticky top-20 z-40 bg-dark-950/80 backdrop-blur py-2">
           <div className="bg-slate-900 border border-slate-800 rounded-lg px-4 py-2 flex items-center gap-3">
               <span className="text-xs font-bold text-slate-500 uppercase">模型 & 画质</span>
               <div className="flex items-center gap-2">
                   <span className="text-xs text-white font-bold bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                        {imageModel.includes('flash') ? 'Banana' : 'Banana Pro'}
                   </span>
                   <span className="text-xs text-brand-400 font-mono bg-brand-900/20 px-2 py-0.5 rounded border border-brand-500/20">
                        {resolution}
                   </span>
               </div>
           </div>
           
           <button 
                onClick={handleGenerateAll}
                className={`px-6 py-2.5 rounded-full font-bold text-sm flex items-center gap-2 transition-all shadow-xl shadow-brand-900/30 ${isGeneratingAll ? 'bg-amber-600 text-white hover:bg-amber-500' : 'bg-gradient-to-r from-brand-600 to-blue-600 text-white hover:scale-105 hover:from-brand-500 hover:to-blue-500'}`}
           >
               {isGeneratingAll ? (
                   <>
                    <PauseCircle size={16} />
                    暂停生成 (Pause)
                   </>
               ) : (
                   <>
                    <Sparkles size={16} />
                    {scenes.some(s => s.startImage) ? '继续生成剩余分镜 (Resume)' : '一键生成全部分镜图片'}
                   </>
               )}
           </button>
      </div>

      {scenes.map((scene, index) => (
        <div key={scene.id} className={`bg-slate-900 rounded-xl border transition-all hover:border-slate-500 shadow-lg overflow-hidden ${isGeneratingAll && expandedScene === scene.id ? 'ring-2 ring-brand-500 border-brand-500' : 'border-slate-700'}`}>
          {/* Header */}
          <div className="p-4 flex items-center justify-between bg-slate-800/80 border-b border-slate-700 cursor-pointer" onClick={() => toggleExpand(scene.id)}>
            <div className="flex items-center gap-4">
              <span className="bg-brand-600 text-white text-xs font-bold px-2 py-1 rounded shadow shadow-brand-500/20">
                分镜 {index + 1}
              </span>
              <div className="flex flex-col">
                  <h3 className="font-semibold text-slate-200 truncate max-w-md">{scene.visual || '未命名分镜'}</h3>
                  <span className="text-xs text-slate-500 truncate max-w-md">{scene.action}</span>
              </div>
            </div>
            <div className="flex items-center gap-4">
                {scene.startImage && <div className="w-8 h-8 rounded border border-brand-500/50 overflow-hidden"><img src={scene.startImage.url} className="w-full h-full object-cover"/></div>}
                <button className="text-slate-400 hover:text-white transition-transform duration-200" style={{ transform: expandedScene === scene.id ? 'rotate(180deg)' : 'rotate(0deg)' }}>
                <ChevronDown />
                </button>
            </div>
          </div>

          {/* Expanded Content */}
          <div className={`border-t border-slate-700/50 bg-slate-900/50 ${expandedScene === scene.id ? 'block' : 'hidden'}`}>
            <div className="p-6 grid grid-cols-1 xl:grid-cols-12 gap-6">
              
              {/* Left: Script & Prompts (4 cols) */}
              <div className="xl:col-span-4 space-y-5">
                <div className="space-y-3">
                    <div className="flex gap-2">
                        <div className="flex-1 space-y-1">
                            <label className="text-[10px] uppercase text-brand-400 font-bold tracking-wider">画面内容</label>
                            <textarea 
                                value={scene.visual}
                                onChange={(e) => onUpdateScene(scene.id, { visual: e.target.value })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-sm text-slate-300 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 transition-all"
                                rows={2}
                            />
                        </div>
                        <div className="flex-1 space-y-1">
                             <label className="text-[10px] uppercase text-brand-400 font-bold tracking-wider">动作</label>
                            <textarea 
                                value={scene.action}
                                onChange={(e) => onUpdateScene(scene.id, { action: e.target.value })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-sm text-slate-300 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 transition-all"
                                rows={2}
                            />
                        </div>
                    </div>
                  
                  <div className="space-y-1">
                        <label className="text-[10px] uppercase text-slate-500 font-bold tracking-wider">运镜</label>
                        <input 
                        value={scene.camera}
                        onChange={(e) => onUpdateScene(scene.id, { camera: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-sm text-slate-300 focus:border-brand-500 focus:outline-none"
                        />
                   </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                        <label className="text-[10px] uppercase text-slate-500 font-bold tracking-wider">对白 (中文)</label>
                        <input 
                        value={scene.dialogue_cn || ''}
                        readOnly
                        className="w-full bg-slate-950/50 border border-slate-800 rounded p-2 text-sm text-slate-400 focus:border-brand-500 focus:outline-none cursor-not-allowed"
                        placeholder="中文意译"
                        />
                    </div>
                    <div className="space-y-1">
                        <label className="text-[10px] uppercase text-brand-400 font-bold tracking-wider">配音 (英文)</label>
                        <input 
                        value={scene.dialogue}
                        onChange={(e) => onUpdateScene(scene.id, { dialogue: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-sm text-slate-300 focus:border-brand-500 focus:outline-none"
                        placeholder="English text"
                        />
                    </div>
                  </div>
                </div>

                 {/* Collapsible Prompt Editor */}
                 <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-950">
                    <div 
                        className="flex items-center justify-between p-2 bg-slate-800/50 cursor-pointer hover:bg-slate-800"
                        onClick={() => setShowPromptId(showPromptId === scene.id ? null : scene.id)}
                    >
                        <span className="text-xs font-bold text-slate-400 flex items-center gap-2">
                            <Wand2 size={12} /> 视觉提示词 (Optimized)
                        </span>
                        {showPromptId === scene.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </div>
                    
                    {showPromptId === scene.id && (
                        <div className="p-3 space-y-3">
                            <div className="flex justify-end gap-2">
                                     <button 
                                        onClick={() => handleRegeneratePrompt(scene)}
                                        disabled={scene.isUpdatingPrompt}
                                        className="text-[10px] px-2 py-1 bg-brand-900/30 text-brand-400 hover:bg-brand-900/50 border border-brand-500/30 rounded flex items-center gap-1 disabled:opacity-50"
                                     >
                                         <RefreshCw size={10} className={scene.isUpdatingPrompt ? 'animate-spin' : ''} />
                                         重生成 Prompt
                                     </button>
                                    <button onClick={() => navigator.clipboard.writeText(scene.imagePrompt)} className="text-slate-500 hover:text-white"><Copy size={12} /></button>
                            </div>

                            <textarea 
                                value={scene.imagePrompt}
                                onChange={(e) => updatePrompt(scene.id, e.target.value)}
                                className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-xs text-green-400 font-mono focus:outline-none leading-relaxed"
                                rows={8}
                            />
                        </div>
                    )}
                 </div>
                 
                 <button 
                    onClick={() => handleBatchGenerate(scene)}
                    disabled={scene.isGeneratingStart || scene.isGeneratingMiddle || scene.isGeneratingEnd || isGeneratingAll}
                    className="w-full py-3 mt-4 bg-brand-600/20 hover:bg-brand-600/30 text-brand-400 border border-brand-500/30 rounded-lg font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                 >
                    <Wand2 size={14} /> 生成该分镜画面
                 </button>
              </div>

              {/* Right: Asset Generation (8 cols) */}
              <div className="xl:col-span-8">
                 <div className="flex flex-col gap-6">
                    
                    {/* Visual Asset Flow */}
                    <div className="flex gap-2 overflow-x-auto pb-4 items-start custom-scrollbar">
                        {/* Start Frame - Always visible */}
                        <AssetCard 
                            label="首帧图" 
                            asset={scene.startImage} 
                            loading={scene.isGeneratingStart} 
                            onGen={() => handleGenerateImage(scene, 'start')} 
                            onEditGen={() => openEditDialog(scene, 'start')}
                            onPreview={onPreview}
                            icon={<ImageIcon size={14} />}
                        />
                        
                        {(videoMode === VideoMode.StartEnd || videoMode === VideoMode.Intermediate) && (
                            <div className="mt-16 text-slate-600 hidden md:block"><ArrowRight size={16} /></div>
                        )}

                        {videoMode === VideoMode.Intermediate && (
                            <>
                                <AssetCard 
                                    label="分镜草稿" 
                                    asset={scene.middleImage} 
                                    loading={scene.isGeneratingMiddle} 
                                    onGen={() => handleGenerateImage(scene, 'middle')} 
                                    onEditGen={() => openEditDialog(scene, 'middle')}
                                    onPreview={onPreview}
                                    icon={<Wand2 size={14} />}
                                    highlight
                                />
                                <div className="mt-16 text-slate-600 hidden md:block"><ArrowRight size={16} /></div>
                            </>
                        )}

                        {(videoMode === VideoMode.StartEnd || videoMode === VideoMode.Intermediate) && (
                            <>
                                <AssetCard 
                                    label="尾帧图" 
                                    asset={scene.endImage} 
                                    loading={scene.isGeneratingEnd} 
                                    onGen={() => handleGenerateImage(scene, 'end')} 
                                    onEditGen={() => openEditDialog(scene, 'end')}
                                    onPreview={onPreview}
                                    icon={<ImageIcon size={14} />}
                                />
                                <div className="mt-16 text-slate-600 hidden md:block"><ArrowRight size={16} /></div>
                            </>
                        )}
                        
                    </div>

                    {/* Audio Section */}
                    <div className="flex items-center gap-4 bg-slate-950/50 p-3 rounded-lg border border-slate-800">
                         <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-slate-400">
                             <Mic size={16} />
                         </div>
                         <div className="flex-1">
                             <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">配音 ({assignedVoice})</span>
                             {scene.audio ? (
                                <div className="flex items-center gap-3 mt-1">
                                    <AudioPlayer url={scene.audio.url} />
                                    <button onClick={() => handleGenerateAudio(scene)} className="text-[10px] text-slate-400 underline hover:text-white">重生成</button>
                                     <a href={scene.audio.url} download={`scene-${index+1}-audio.wav`} className="text-slate-400 hover:text-white"><Download size={14}/></a>
                                </div>
                             ) : (
                                <div className="flex items-center gap-2 mt-1">
                                    <button 
                                        disabled={!scene.dialogue || scene.isGeneratingAudio || isGeneratingAll}
                                        onClick={() => handleGenerateAudio(scene)}
                                        className="text-xs bg-slate-800 hover:bg-slate-700 px-3 py-1 rounded text-slate-300 transition-colors disabled:opacity-50"
                                    >
                                        {scene.isGeneratingAudio ? '生成中...' : '生成语音 (SOTA AI)'}
                                    </button>
                                    {!scene.dialogue && <span className="text-[10px] text-slate-600">无对白</span>}
                                </div>
                             )}
                         </div>
                    </div>

                 </div>
                 {scene.error && (
                    <div className="mt-3 text-red-400 text-xs bg-red-900/20 p-2 rounded border border-red-900/50 flex items-center gap-2">
                       <div className="w-1.5 h-1.5 rounded-full bg-red-500"></div>
                      {scene.error}
                    </div>
                 )}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

const AudioPlayer = ({ url }: { url: string }) => {
    const audioRef = useRef<HTMLAudioElement>(null);
    const [playing, setPlaying] = useState(false);

    const toggle = () => {
        if (!audioRef.current) return;
        if (playing) {
            audioRef.current.pause();
        } else {
            audioRef.current.play();
        }
        setPlaying(!playing);
    };

    return (
        <div className="flex items-center gap-2">
            <audio 
                ref={audioRef} 
                src={url} 
                onEnded={() => setPlaying(false)} 
                className="hidden"
            />
            <button 
                onClick={toggle}
                className="w-8 h-8 rounded-full bg-brand-600 text-white flex items-center justify-center hover:bg-brand-500 transition-colors"
            >
                {playing ? <Pause size={14} fill="white" /> : <Play size={14} fill="white" />}
            </button>
            <span className="text-xs text-brand-400 font-mono">WAV</span>
        </div>
    )
}

const AssetCard = ({ label, asset, loading, onGen, onEditGen, onPreview, icon, highlight, disabled }: any) => (
  <div className={`w-32 flex-shrink-0 space-y-2 ${disabled ? 'opacity-50 grayscale' : ''}`}>
    <div className={`aspect-[9/16] bg-slate-950 rounded-lg border ${highlight ? 'border-brand-500/50' : 'border-slate-800'} flex items-center justify-center relative overflow-hidden group`}>
      {loading && <AnalysisLoader mode="generation" variant="contained" />}
      
      {asset ? (
        <>
          <img src={asset.url} className="w-full h-full object-cover" />
          
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
             <button onClick={() => onPreview(asset.url, 'image')} className="p-1.5 bg-brand-600 rounded-full text-white hover:text-white transform hover:scale-110 transition-transform shadow-lg">
               <Maximize2 size={14} />
             </button>
              <a 
                href={asset.url} 
                download={`${label}.jpg`}
                onClick={(e) => e.stopPropagation()}
                className="p-1.5 bg-slate-600 rounded-full text-white hover:text-white transform hover:scale-110 transition-transform shadow-lg"
              >
               <Download size={14} />
             </a>
          </div>
        </>
      ) : (
        !loading && <span className="text-[10px] text-slate-600 text-center px-2 uppercase font-medium">{label}</span>
      )}
    </div>
    
    <div className="flex gap-1">
        <button 
        disabled={loading || disabled}
        onClick={onGen}
        className={`flex-1 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 transition-colors ${asset ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-700 hover:bg-slate-600 text-white'} ${disabled ? 'cursor-not-allowed' : ''}`}
        >
        {asset ? <RefreshCw size={10} /> : icon}
        {asset ? '重生成' : '生成'}
        </button>
        
        {asset && onEditGen && (
            <button 
                disabled={loading}
                onClick={onEditGen}
                className="w-6 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded flex items-center justify-center transition-colors"
                title="修改提示词并重新生成"
            >
                <Edit3 size={10} />
            </button>
        )}
    </div>
  </div>
);

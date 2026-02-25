
import React, { useState, useEffect } from 'react';
import { Key, Eye, EyeOff, CheckCircle, XCircle, Loader2, ExternalLink, X, Shield } from 'lucide-react';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (key: string) => void;
  currentKey: string;
}

type ValidationStatus = 'idle' | 'validating' | 'valid' | 'invalid';

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose, onSave, currentKey }) => {
  const [inputKey, setInputKey] = useState(currentKey);
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState<ValidationStatus>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setInputKey(currentKey);
      setStatus(currentKey ? 'valid' : 'idle');
      setErrorMsg('');
    }
  }, [isOpen, currentKey]);

  const validateKey = async () => {
    const key = inputKey.trim();
    if (!key) {
      setStatus('invalid');
      setErrorMsg('请输入 API Key');
      return;
    }
    if (!key.startsWith('AIza') || key.length < 30) {
      setStatus('invalid');
      setErrorMsg('格式不正确，Google API Key 通常以 "AIza" 开头');
      return;
    }

    setStatus('validating');
    setErrorMsg('');

    try {
      // 使用一个简单的请求验证 Key 是否有效
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`,
        { signal: AbortSignal.timeout(8000) }
      );

      if (response.ok) {
        setStatus('valid');
      } else if (response.status === 400) {
        setStatus('invalid');
        setErrorMsg('API Key 格式无效');
      } else if (response.status === 401 || response.status === 403) {
        setStatus('invalid');
        setErrorMsg('API Key 无效或没有权限，请检查 Key 是否正确');
      } else if (response.status === 429) {
        // 被限流也说明 Key 是有效的
        setStatus('valid');
      } else {
        setStatus('invalid');
        setErrorMsg(`验证失败 (HTTP ${response.status})，请重试`);
      }
    } catch (e: any) {
      if (e.name === 'TimeoutError') {
        setStatus('invalid');
        setErrorMsg('网络超时，请检查网络后重试');
      } else {
        setStatus('invalid');
        setErrorMsg('网络错误，请检查网络连接');
      }
    }
  };

  const handleSave = () => {
    if (status === 'valid') {
      onSave(inputKey.trim());
      onClose();
    }
  };

  const handleClear = () => {
    setInputKey('');
    setStatus('idle');
    setErrorMsg('');
    onSave('');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" />
      <div
        className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl shadow-black/50 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header gradient bar */}
        <div className="h-1 w-full bg-gradient-to-r from-teal-500 via-brand-500 to-blue-600" />

        {/* Header */}
        <div className="px-8 pt-8 pb-6 flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-gradient-to-br from-teal-500/20 to-brand-600/30 border border-brand-500/30 rounded-2xl flex items-center justify-center">
              <Key className="text-brand-400" size={22} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Google API Key 设置</h2>
              <p className="text-xs text-slate-500 mt-0.5">配置后即可使用所有 AI 功能</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-white transition-colors p-1 rounded-lg hover:bg-slate-800"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="px-8 pb-8 space-y-6">
          {/* Info Box */}
          <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl p-4 flex items-start gap-3">
            <Shield size={16} className="text-blue-400 mt-0.5 flex-shrink-0" />
            <div className="text-xs text-slate-300 space-y-1">
              <p><span className="text-blue-300 font-medium">安全说明：</span>您的 API Key 仅保存在浏览器本地，不会上传到任何服务器。</p>
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-brand-400 hover:text-brand-300 underline underline-offset-2 transition-colors"
              >
                <ExternalLink size={11} /> 前往 Google AI Studio 获取免费 API Key
              </a>
            </div>
          </div>

          {/* Input */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-300">
              API Key <span className="text-slate-600 text-xs font-normal ml-1">(以 AIza 开头)</span>
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={inputKey}
                onChange={(e) => {
                  setInputKey(e.target.value);
                  setStatus('idle');
                  setErrorMsg('');
                }}
                onKeyDown={(e) => e.key === 'Enter' && validateKey()}
                placeholder="AIzaSy..."
                className={`w-full bg-slate-950 border rounded-xl px-4 py-3.5 pr-12 text-sm font-mono text-slate-200 placeholder-slate-700 outline-none transition-all ${
                  status === 'valid'
                    ? 'border-green-500/60 focus:ring-2 focus:ring-green-500/30'
                    : status === 'invalid'
                    ? 'border-red-500/60 focus:ring-2 focus:ring-red-500/30'
                    : 'border-slate-700 focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors p-1"
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {/* Status message */}
            <div className="min-h-[20px] flex items-center gap-2">
              {status === 'validating' && (
                <span className="flex items-center gap-1.5 text-xs text-brand-400">
                  <Loader2 size={12} className="animate-spin" /> 正在验证 Key 有效性...
                </span>
              )}
              {status === 'valid' && (
                <span className="flex items-center gap-1.5 text-xs text-green-400">
                  <CheckCircle size={12} /> API Key 验证通过，可以正常使用
                </span>
              )}
              {status === 'invalid' && (
                <span className="flex items-center gap-1.5 text-xs text-red-400">
                  <XCircle size={12} /> {errorMsg}
                </span>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={validateKey}
              disabled={status === 'validating' || !inputKey.trim()}
              className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium rounded-xl transition-all border border-slate-700 hover:border-slate-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm"
            >
              {status === 'validating' ? (
                <><Loader2 size={15} className="animate-spin" /> 验证中...</>
              ) : (
                <><CheckCircle size={15} /> 验证 Key</>
              )}
            </button>
            <button
              onClick={handleSave}
              disabled={status !== 'valid'}
              className="flex-1 py-3 bg-gradient-to-r from-teal-600 to-brand-600 hover:from-teal-500 hover:to-brand-500 text-white font-bold rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm shadow-lg shadow-brand-900/30"
            >
              <Key size={15} /> 保存并使用
            </button>
          </div>

          {/* Clear button */}
          {currentKey && (
            <button
              onClick={handleClear}
              className="w-full py-2.5 text-slate-500 hover:text-red-400 text-xs transition-colors border-t border-slate-800 pt-4 mt-2 flex items-center justify-center gap-1.5"
            >
              <XCircle size={13} /> 清除已保存的 Key，恢复默认
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// Hook for managing API Key state
export const useApiKey = () => {
  const STORAGE_KEY = 'tiktok_ai_studio_api_key';
  
  const [apiKey, setApiKeyState] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const setApiKey = (key: string) => {
    try {
      if (key) {
        localStorage.setItem(STORAGE_KEY, key);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    setApiKeyState(key);
  };

  return { apiKey, setApiKey };
};

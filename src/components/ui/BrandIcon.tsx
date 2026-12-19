import OpenAI from '@lobehub/icons/es/OpenAI';
import Gemini from '@lobehub/icons/es/Gemini';
import Antigravity from '@lobehub/icons/es/Antigravity';
import { FaTelegramPlane, FaInstagram, FaLinkedinIn } from 'react-icons/fa';
type Brand = 'telegram' | 'instagram' | 'linkedin' | 'chatgpt' | 'gemini' | 'antigravity';
export function BrandIcon({ brand, size = 24 }: { brand: Brand; size?: number }) {
  return <span className={`brand-symbol brand-symbol--${brand}`} style={{ width: size, height: size }} aria-hidden="true">
    {brand === 'chatgpt' && <OpenAI size={size * 0.8} />}
    {brand === 'gemini' && <Gemini.Color size={size * 0.85} />}
    {brand === 'antigravity' && <Antigravity.Color size={size * 0.85} />}
    {brand === 'telegram' && <FaTelegramPlane size={size * 0.7} color="#fff" />}
    {brand === 'instagram' && <FaInstagram size={size * 0.7} color="#fff" />}
    {brand === 'linkedin' && <FaLinkedinIn size={size * 0.7} color="#fff" />}
  </span>;
}

import { HeartHandshake } from 'lucide-react';

export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const dims =
    size === 'sm' ? 'w-8 h-8 rounded-xl' : size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-10 h-10 rounded-xl';
  const iconDims = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';
  return (
    <div
      className={`${dims} bg-gradient-to-br from-[#DF6B45] to-[#C94D2B] text-white flex items-center justify-center shadow-sm shrink-0`}
      aria-hidden="true"
    >
      <HeartHandshake className={iconDims} />
    </div>
  );
}

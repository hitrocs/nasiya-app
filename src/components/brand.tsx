/* eslint-disable @next/next/no-img-element */
// BESHCHINOR logotipi: brendbookdagi asl fayllar (o'zgartirilmagan). Shrift, rang va nisbatlar o'zgartirilmaydi.

export function BrandMark({ className = "size-10" }: { className?: string }) {
  return <img src="/brand/mark-192.png" alt="BESHCHINOR" className={`${className} shrink-0 object-contain`} />;
}

export function BrandLogo({ className = "h-7" }: { className?: string }) {
  return <img src="/brand/logo-horizontal.png" alt="BESHCHINOR" className={`${className} w-auto object-contain`} />;
}

// 8 : 13 : 8 nisbat, oraliq 3 (jami 32). Faqat gorizontal.
export function ZebraStripes({ className = "h-2" }: { className?: string }) {
  return <div aria-hidden className={`zebra w-full ${className}`} />;
}

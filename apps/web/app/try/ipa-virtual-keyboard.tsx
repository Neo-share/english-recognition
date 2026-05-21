'use client'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'

/**
 * 美式英语常用 IPA 符号分组（含音节界、重音、元音、辅音及常见辅音丛）。
 * 用户点击即通过 onInsert 插入对应字符串。
 */
export const AMERICAN_IPA_KEY_SECTIONS: { label: string; keys: string[] }[] = [
  {
    label: '分界与重音',
    keys: ['/', 'ˈ', 'ˌ', 'ː'],
  },
  {
    label: '单元音',
    keys: ['i', 'ɪ', 'ɛ', 'æ', 'ɑ', 'ɔ', 'ʊ', 'u', 'ə', 'ʌ', 'ɜ', 'ɚ'],
  },
  {
    label: '双元音',
    keys: ['eɪ', 'aɪ', 'aʊ', 'oʊ', 'ɔɪ', 'ɪə', 'eə', 'ʊə'],
  },
  {
    label: '塞音 / 塞擦音',
    keys: ['p', 'b', 't', 'd', 'k', 'g', 'tʃ', 'dʒ'],
  },
  {
    label: '摩擦音',
    keys: ['f', 'v', 'θ', 'ð', 's', 'z', 'ʃ', 'ʒ', 'h'],
  },
  {
    label: '鼻音 / 近音',
    keys: ['m', 'n', 'ŋ', 'l', 'ɹ', 'j', 'w'],
  },
]

type Props = {
  onInsert: (symbol: string) => void
  disabled?: boolean
  className?: string
}

/** 对话框内美式 IPA 虚拟键盘：点击符号插入到输入框光标处 */
export function AmericanIpaVirtualKeyboard({ onInsert, disabled, className }: Props) {
  return (
    <section
      aria-label="美式 IPA 虚拟键盘"
      className={cn('rounded-md border border-border bg-muted/40 p-3 text-sm', className)}
    >
      <p className="mb-2 text-xs font-medium text-muted-foreground">点击下方符号插入到光标位置</p>
      <div className="space-y-3">
        {AMERICAN_IPA_KEY_SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">
              {section.label}
            </p>
            <div className="flex flex-wrap">
              {section.keys.map((sym) => (
                <Button
                  key={`${section.label}-${sym}`}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  className={cn('mb-1 mr-1 h-8 min-w-[2rem] px-2 font-mono text-xs leading-none')}
                  title={sym}
                  aria-label={`插入符号 ${sym}`}
                  onClick={() => onInsert(sym)}
                >
                  {sym}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

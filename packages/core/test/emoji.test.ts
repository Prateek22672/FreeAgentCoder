import { describe, expect, it } from 'vitest';
import { emojiIn, emojiProblem } from '../src/util/emoji';

describe('emoji in an app’s screens (the owner, 28 Nov: "icons, not emojis")', () => {
  it('finds the emoji a page adds, one each, and leaves text symbols and comments alone', () => {
    expect(emojiIn('<h2>🐶 Pets</h2><p>📅 Today 📅</p>')).toEqual(['🐶', '📅']);
    expect(emojiIn('<footer>© 2026 Paws™ · 4 → 5</footer>')).toEqual([]);
    expect(emojiIn('// 🐶 a comment\n/* ✨ */ const a = 1;')).toEqual([]);
    expect(emojiIn('<span>✂️ Grooming</span>')).toEqual(['✂️']);
  });

  it('sends a screen back once, naming the lucide-react icon for each emoji, then lets the next try through', () => {
    const page = '<Card><span>🐶</span> Today’s dogs <span>✂️</span> <span>💰</span></Card>';
    const first = emojiProblem('/app/src/pages/PetsFirst.tsx', undefined, page, 'A booking app for my pet salon', 'src/pages/PetsFirst.tsx');
    expect(first).toContain('Not written: src/pages/PetsFirst.tsx puts emoji');
    expect(first).toContain('🐶 → Dog');
    expect(first).toContain('✂️ → Scissors');
    expect(first).toContain('💰 → Wallet');
    expect(first).toContain("from 'lucide-react'");
    expect(emojiProblem('/app/src/pages/PetsFirst.tsx', undefined, page, 'A booking app for my pet salon', 'src/pages/PetsFirst.tsx')).toBeUndefined();
  });

  it('says nothing for emoji already in the file, for files that are not screens, or when emoji were asked for', () => {
    const before = '<p>🎉 Done</p>';
    expect(emojiProblem('/app/src/pages/Old.tsx', before, `${before}<p>more</p>`, 'fix the layout', 'src/pages/Old.tsx')).toBeUndefined();
    expect(emojiProblem('/app/README.md', undefined, '# 🐶 Paws', 'write a readme', 'README.md')).toBeUndefined();
    expect(emojiProblem('/app/src/lib/store.ts', undefined, "const label = '🐶';", 'a pet app', 'src/lib/store.ts')).toBeUndefined();
    expect(emojiProblem('/app/src/pages/Fun.tsx', undefined, '<p>🐶</p>', 'a playful page with emojis for kids', 'src/pages/Fun.tsx')).toBeUndefined();
  });
});

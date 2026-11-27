class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private voiceEnabled = true;
  private musicEnabled = false;
  private musicInterval: number | null = null;
  private musicStep = 0;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute) {
      this.stopMusic();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
  }

  public setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public toggleMusic(enable?: boolean): boolean {
    const next = enable !== undefined ? enable : !this.musicEnabled;
    this.musicEnabled = next;
    if (next && !this.muted) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
    return this.musicEnabled;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delay = 0
  ): void {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  public speakArabic(text: string): void {
    if (this.muted || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ar-SA';
      utterance.rate = 1.0;
      utterance.pitch = 1.05;
      utterance.volume = 0.9;
      const voices = window.speechSynthesis.getVoices();
      const arabicVoice = voices.find((v) => v.lang.startsWith('ar'));
      if (arabicVoice) {
        utterance.voice = arabicVoice;
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors on unsupported browsers
    }
  }

  public playClick(): void {
    this.playTone(620, 0.08, 'triangle', 0.08);
  }

  public playCellSelect(): void {
    this.playTone(440, 0.1, 'sine', 0.1);
    this.playTone(660, 0.14, 'triangle', 0.1, 0.07);
  }

  public playTick(): void {
    this.playTone(880, 0.06, 'sine', 0.07);
  }

  public playStartMatch(): void {
    this.playTone(392, 0.14, 'triangle', 0.14, 0);
    this.playTone(523.25, 0.14, 'triangle', 0.14, 0.12);
    this.playTone(659.25, 0.2, 'triangle', 0.16, 0.24);
    this.playTone(783.99, 0.35, 'sine', 0.18, 0.38);
    this.speakArabic('بدأت المسابقة، بالتوفيق للجميع');
  }

  public playCorrect(): void {
    this.playTone(523.25, 0.14, 'triangle', 0.16, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.16, 0.1);
    this.playTone(783.99, 0.18, 'triangle', 0.18, 0.2);
    this.playTone(1046.5, 0.35, 'sine', 0.2, 0.32);
    this.speakArabic('أحسنت! إجابة صحيحة');
  }

  public playWrong(): void {
    this.playTone(310, 0.18, 'sawtooth', 0.09, 0);
    this.playTone(220, 0.32, 'sawtooth', 0.09, 0.16);
    this.speakArabic('خطأ، حظ أوفر');
  }

  public playTimeout(): void {
    this.playTone(392, 0.15, 'square', 0.07, 0);
    this.playTone(293.66, 0.15, 'square', 0.07, 0.16);
    this.playTone(220, 0.35, 'square', 0.07, 0.32);
    this.speakArabic('انتهى الوقت المحدد، حظ أوفر');
  }

  public playVictory(teamName?: string): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const delays = [0, 0.12, 0.24, 0.36, 0.52, 0.66];
    notes.forEach((n, idx) => {
      this.playTone(n, idx === notes.length - 1 ? 0.55 : 0.16, 'triangle', 0.18, delays[idx]);
    });
    this.speakArabic(
      teamName ? `مبروك الفوز لفريق ${teamName}` : 'مبروك الفوز بالمسابقة'
    );
  }

  public playDraw(): void {
    this.playTone(440, 0.2, 'sine', 0.14, 0);
    this.playTone(554.37, 0.2, 'sine', 0.14, 0.18);
    this.playTone(440, 0.35, 'sine', 0.14, 0.36);
    this.speakArabic('انتهت الجولة بالتعادل بين الفريقين');
  }

  private startMusic(): void {
    if (this.musicInterval !== null || typeof window === 'undefined') return;
    // Gentle quiz-show marimba ostinato (D minor pentatonic / Hijaz flavor)
    const scale = [293.66, 349.23, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23];
    this.musicInterval = window.setInterval(() => {
      if (this.muted || !this.musicEnabled) return;
      const freq = scale[this.musicStep % scale.length];
      this.playTone(freq, 0.24, 'sine', 0.035);
      if (this.musicStep % 4 === 0) {
        this.playTone(146.83, 0.35, 'triangle', 0.03);
      }
      this.musicStep++;
    }, 450);
  }

  private stopMusic(): void {
    if (this.musicInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
  }
}

export const soundEngine = new SoundEngine();

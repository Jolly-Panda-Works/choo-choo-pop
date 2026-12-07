const profiles = {
  low: { name: 'low', pixelRatio: 1, fps: 30, effects: false },
  balanced: { name: 'balanced', pixelRatio: 1.5, fps: 45, effects: true },
  high: { name: 'high', pixelRatio: 2, fps: 60, effects: true },
};

let profile;

export function getVisualQuality() {
  if (!profile) {
    const { deviceMemory, hardwareConcurrency, maxTouchPoints } = navigator;
    const coarse = maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches;
    const constrained = (deviceMemory > 0 && deviceMemory <= 2)
      || (hardwareConcurrency > 0 && hardwareConcurrency <= 2)
      || (coarse && ((deviceMemory > 0 && deviceMemory <= 4) || (hardwareConcurrency > 0 && hardwareConcurrency <= 4)));
    profile = constrained ? profiles.low : coarse ? profiles.balanced : profiles.high;
    document.documentElement.dataset.visualQuality = profile.name;
  }
  return profile;
}

export function reduceVisualQuality(current) {
  const active = getVisualQuality();
  if (active !== current || active === profiles.low) return active;
  profile = active === profiles.high ? profiles.balanced : profiles.low;
  document.documentElement.dataset.visualQuality = profile.name;
  return profile;
}

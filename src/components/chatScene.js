export const shades = { Walnut: 0, Honey: 22, Emerald: 112, Lagoon: 151, Sapphire: 194,
  Iris: 235, Orchid: 275, Rose: 312, Ember: 342 }

export function previewAngle(userId, friends) {
  try {
    const last = localStorage.getItem('infinity:last-personal:' + userId)
    const friend = friends.find(f => String(f.id) === last) ?? friends[0]
    if (friend) {
      const name = localStorage.getItem(`infinity:scene:${userId}:personal:${friend.id}`)
      if (Object.hasOwn(shades, name)) return shades[name]
    }
  } catch { /* Storage can be disabled. */ }
  return 0
}

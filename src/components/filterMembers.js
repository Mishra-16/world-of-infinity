export function filterMembers(friends, query) {
  const term = query.trim().replace(/^@/, '').toLowerCase()
  return friends.filter(friend => [friend.username, friend.displayName, friend.display_name]
    .some(name => name?.toLowerCase().includes(term)))
}

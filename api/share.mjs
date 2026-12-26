import { shareResponse, shell, font } from '../server/bundle.mjs'

export default {
  fetch(request) {
    const url = new URL(request.url)
    const path = url.pathname.startsWith('/share/')
      ? url.pathname
      : '/share/' + (url.searchParams.get('path') ?? '')
    return shareResponse(path, request.method, 'https://codexwrapped.com', shell, font)
  },
}

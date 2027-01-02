(() => {
  const el = document.querySelector('.page-head p.muted')
  return JSON.stringify({
    header: el ? el.innerText.replace(/\s+/g, ' ').trim() : null,
    now: new Date().toString(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone
  })
})()

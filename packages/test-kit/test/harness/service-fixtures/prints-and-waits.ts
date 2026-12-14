console.log(JSON.stringify({ kind: "prints-and-waits" }))

// the timer keeps the process alive until the launcher stops it
setInterval(() => {}, 60_000)

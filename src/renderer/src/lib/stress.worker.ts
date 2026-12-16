// İşlemci stres testi: her çekirdek için bir tane çalışır, durdurmak için terminate() edilir
let x = 0
for (;;) {
  for (let i = 1; i < 5_000_000; i++) x += Math.sqrt(i) * Math.sin(i) - Math.cos(x)
  if (x === 42) postMessage(x)
}

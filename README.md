# 🤖 Solana Pump.fun Trading Bot

Bot trading otomatis yang scan token baru dari pump.fun setiap 60 detik,
dengan strategi Take Profit 3 tahap dan Stop Loss -30%.

---

## 🎯 Strategi Trading

| Stage   | Trigger  | Aksi                     |
|---------|----------|--------------------------|
| TP1     | +100%    | Jual 50% posisi          |
| TP2     | +50%     | Jual 30% sisa posisi     |
| TP3     | +30%     | Jual 100% sisa (semua)   |
| SL      | -30%     | Jual 100% (stop loss)    |

### Contoh Perhitungan:
- Beli: 0.1 SOL → dapat 1.000.000 token
- TP1 (+100%): Jual 500.000 token → dapat ±0.20 SOL (+0.10 profit)
- TP2 (+50%): Jual 150.000 token → dapat ±0.075 SOL  
- TP3 (+30%): Jual 350.000 token → dapat ±0.065 SOL
- Total profit: ~+0.24 SOL dari investasi 0.1 SOL

---

## 📋 Persyaratan

- Node.js >= 18.x
- VPS Ubuntu/Debian (disarankan 2 vCPU, 2GB RAM)
- Wallet Solana baru (KHUSUS bot, jangan pakai wallet utama!)
- Minimal saldo: 0.5-1 SOL (untuk gas fee + modal trading)
- RPC endpoint (Helius/QuickNode untuk performa terbaik)

---

## 🚀 Cara Deploy (VPS Ubuntu)

### Langkah 1 — Siapkan VPS

```bash
# Update sistem
sudo apt update && sudo apt upgrade -y

# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verifikasi
node --version   # harus v20.x
npm --version
```

### Langkah 2 — Upload & Install Bot

```bash
# Buat folder
mkdir -p ~/solana-pump-bot && cd ~/solana-pump-bot

# Upload file bot (dari komputer lokal):
scp -r ./solana-pump-bot/* user@IP_VPS:~/solana-pump-bot/

# Install dependencies
npm install
```

### Langkah 3 — Konfigurasi .env

```bash
cp .env.example .env
nano .env
```

Isi nilai berikut:
```env
PRIVATE_KEY=your_wallet_private_key_base58
RPC_URL=https://mainnet.helius-rpc.com/?api-key=YOUR_HELIUS_KEY
POSITION_SIZE=0.1
MAX_TRADES=5
MAX_DAILY_LOSS=1.0
DISCORD_WEBHOOK=https://discord.com/api/webhooks/...   (opsional)
```

### ⚠️ Cara Dapat Private Key (Base58):
```bash
# Jika pakai Phantom Wallet:
# Settings → Security & Privacy → Export Private Key

# Jika pakai Solana CLI:
solana-keygen new --outfile ~/bot-wallet.json
cat ~/bot-wallet.json   # array angka, perlu dikonversi ke base58

# Konversi JSON ke base58 (jalankan sekali):
node -e "
const fs=require('fs');
const bs58=require('bs58');
const key=JSON.parse(fs.readFileSync('./bot-wallet.json'));
console.log(bs58.encode(Buffer.from(key)));
"
```

### Langkah 4 — Jalankan dengan PM2 (agar tetap berjalan)

```bash
# Install PM2
npm install -g pm2

# Start bot
pm2 start bot.js --name "pump-bot"

# Auto-start setelah reboot
pm2 startup
pm2 save

# Monitoring
pm2 status
pm2 logs pump-bot
pm2 logs pump-bot --lines 100
```

### Langkah 5 — Akses Dashboard UI

```bash
# Buka di browser
http://IP_VPS:3000

# Jika pakai firewall, buka port dulu:
sudo ufw allow 3000
```

---

## 🔧 Pengoperasian

### Start / Stop Bot
```bash
pm2 start pump-bot    # mulai
pm2 stop pump-bot     # hentikan
pm2 restart pump-bot  # restart
pm2 delete pump-bot   # hapus dari PM2
```

### Lihat Log Real-time
```bash
pm2 logs pump-bot --follow
# atau
tail -f ~/solana-pump-bot/logs/bot.log
```

### Update Konfigurasi
```bash
nano ~/solana-pump-bot/config.js
# Edit nilai yang diinginkan, lalu:
pm2 restart pump-bot
```

### Ubah Ukuran Posisi
```bash
nano ~/solana-pump-bot/.env
# Ubah POSITION_SIZE=0.2
pm2 restart pump-bot
```

### Jual Posisi Manual
Buka dashboard → Klik tombol "Jual" pada posisi yang ingin ditutup.

Atau via API:
```bash
curl -X POST http://localhost:3000/api/sell \
  -H "Content-Type: application/json" \
  -d '{"mint":"TOKEN_MINT_ADDRESS","pct":1.0}'
```

---

## 💡 Tips Optimasi

### RPC Endpoint
Gunakan Helius (gratis tier tersedia) untuk kecepatan terbaik:
1. Daftar di https://helius.dev
2. Copy API key
3. Set di .env: `RPC_URL=https://mainnet.helius-rpc.com/?api-key=KEY`

### Filter Token
Sesuaikan di `config.js`:
```javascript
MIN_LIQUIDITY_SOL:   5,   // naikkan untuk keamanan lebih
MAX_TOKEN_AGE_MINUTES: 5, // turunkan untuk token yang lebih fresh
MIN_HOLDERS:         20,  // naikkan untuk filter lebih ketat
```

### Position Sizing (Risk Management)
- Mulai dengan 0.05-0.1 SOL per trade
- Maksimum 5-10% dari total modal per posisi
- Aktifkan MAX_DAILY_LOSS untuk batasi kerugian harian

### Trailing Stop
```javascript
// Di config.js:
TRAILING_STOP: true,
TRAILING_PCT:  0.15,  // jual jika turun 15% dari harga tertinggi
```

---

## 🔒 Keamanan

1. **JANGAN** simpan private key di file yang di-push ke GitHub
2. Gunakan wallet BARU khusus bot, bukan wallet utama
3. Isi SOL secukupnya saja (tidak perlu banyak)
4. Pasang firewall VPS, batasi akses port 3000 hanya dari IP Anda:
   ```bash
   sudo ufw allow from YOUR_IP to any port 3000
   ```
5. Aktifkan `MAX_DAILY_LOSS` untuk limit kerugian harian

---

## ⚠️ Disclaimer

Bot ini untuk tujuan edukasi. Trading crypto memiliki risiko tinggi.
Pump.fun adalah pasar yang sangat volatile. Selalu gunakan modal
yang siap hilang. Tidak ada jaminan profit.

---

## 🐛 Troubleshooting

### "PRIVATE_KEY tidak ditemukan"
→ Pastikan file `.env` ada dan terisi dengan benar

### "Transaction gagal / timeout"
→ Ganti RPC ke Helius/QuickNode yang lebih cepat

### "Insufficient funds"
→ Isi SOL ke wallet bot. Butuh ≥ (POSITION_SIZE × MAX_TRADES) + gas fee

### Bot tidak beli apapun
→ Cek filter di config.js — mungkin MIN_LIQUIDITY terlalu tinggi
→ Lihat log: `pm2 logs pump-bot` untuk alasan skip token

### Dashboard tidak bisa diakses
→ Cek firewall: `sudo ufw status`
→ Cek port: `ss -tlnp | grep 3000`

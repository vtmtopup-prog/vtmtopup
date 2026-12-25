"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { auth } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import Image from "next/image";
import {
  ChevronLeft,
  HomeIcon,
  Phone,
  Wallet,
  Info,
  RefreshCw,
  Facebook,
  Youtube,
  Check,
  Send,
  Compass,
  PlayCircle,
  Blocks,
  ShoppingCart,
} from "lucide-react";
import Link from "next/link";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import Footer from "@/components/ui/Footer";
import SpeedDial from "@/components/SpeedDial";
export default function TopUpPage() {
  const routerParams = useParams();
  const slug = routerParams?.slug || "";

  const [selectedOption, setSelectedOption] = useState(undefined);
  const [selectedPayment, setSelectedPayment] = useState("wallet");
  const [playerId, setPlayerId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [submittingUnipin, setSubmittingUnipin] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [apiError, setApiError] = useState("");
  const { topupProducts, currentUser, createOrder } = useApp();

  // Find product from context (dynamic), fallback to a default placeholder
  const product = (topupProducts || []).find((p) => p.slug === slug) || {
    name: slug ? decodeURIComponent(slug).replace(/-/g, " ") : "Top Up Product",
    image: "https://placehold.co/80x80.png",
    category: "Game / Top up",
    rechargeOptions: [],
  };

  const isUnipin =
    slug === "unipin-voucher-bd" ||
    String(product.category || "")
      .toUpperCase()
      .includes("VOUCHER");
  const formatPriceDisplay = (priceStr) => {
    if (!priceStr) return "";
    const num = priceStr.replace(/[^0-9.]/g, "");
    return `৳${num}`;
  };

  const getNumericPrice = (priceStr) => {
    if (!priceStr) return "0";
    return priceStr.replace(/[^0-9.]/g, "") || "0";
  };

  const selectedPrice = getNumericPrice(
    (product.rechargeOptions || []).find((opt) => opt.id === selectedOption)
      ?.price,
  );

  const handleCheckId = async () => {
    if (!playerId.trim()) {
      setApiError("প্রথমে আপনার গেম আইডি (UID) টাইপ করুন");
      return;
    }

    setLoading(true);
    setApiError("");
    setPlayerName("");

    try {
      const res = await fetch(
        `/api/ff-info?uid=${encodeURIComponent(playerId.trim())}`,
      );
      const data = await res.json();

      if (data.status === true && data.data?.username) {
        setPlayerName(data.data.username);
      } else {
        setApiError(
          data.message ||
            "প্লেয়ার আইডি পাওয়া যায়নি বা সার্ভারে সমস্যা হয়েছে।",
        );
      }
    } catch (err) {
      console.error("Player ID lookup error:", err);
      setApiError(
        "প্লেয়ার আইডি চেক করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleBuyNow = async () => {
    if (submittingUnipin) return;
    setErrorMsg("");
    if (isUnipin) {
      setErrorMsg("UniPin Voucher সার্ভিসটি সাময়িকভাবে বন্ধ রাখা হয়েছে।");
      return;
    }
    if (!selectedOption) {
      setErrorMsg("দয়া করে ধাপ ১ থেকে একটি রিচার্জ অপশন নির্বাচন করুন");
      return;
    }
    if (!playerId.trim()) {
      setErrorMsg("দয়া করে ধাপ ২ এ আপনার গেম আইডি (Player UID) প্রদান করুন");
      return;
    }

    const optObj = (product.rechargeOptions || []).find(
      (o) => o.id === selectedOption,
    );
    const unitPrice = Number(selectedPrice) || 0;
    const idempotencyKey = `${slug}_${optObj?.id || "opt"}_${playerId.trim()}_${Math.floor(Date.now() / 5000)}`;

    setSubmittingUnipin(true);
    try {
      const token = auth?.currentUser ? await auth.currentUser.getIdToken() : "";
      const res = await fetch("/api/orders/instant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          slug,
          packageId: optObj?.id || "",
          productName: product.name,
          packageName: optObj?.name || product.name,
          qty: 1,
          playerId: playerId.trim(),
          paymentMethod:
            selectedPayment === "wallet"
              ? "Wallet Balance"
              : "Instant Pay (Auto)",
          idempotencyKey,
          userName: currentUser?.name || "Customer",
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status === false) {
        setErrorMsg(data.message || "অর্ডার সম্পন্ন করা যায়নি।");
        return;
      }
      setPlacedOrder({
        id: data.orderId,
        item: `${product.name} - ${optObj?.name || ""}`,
        amount: unitPrice,
        uid: playerId.trim(),
        status: data.deliveryStatus || "Processing",
        message: data.message,
      });
    } catch {
      setErrorMsg("নেটওয়ার্ক সমস্যা! আবার চেষ্টা করুন।");
    } finally {
      setSubmittingUnipin(false);
    }
  };
  return (
    <div className="flex flex-col min-h-screen text-foreground">
      <main className="flex-grow container mx-auto p-2 space-y-4 pb-32">
        {isUnipin && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-sm font-semibold text-center">
            ⚠️ UniPin Voucher-এর সব কার্যক্রম সাময়িকভাবে বন্ধ রাখা হয়েছে।
          </div>
        )}
        <Card className="overflow-hidden bg-white dark:bg-card rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800">
          <CardContent className="p-2 flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center border border-slate-200 dark:border-slate-800">
              <Image
                src={product.image}
                alt={product.name}
                width={80}
                height={80}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-wide text-slate-900 dark:text-white uppercase">
                {product.name}
              </h2>
              <span className="inline-block mt-1.5 px-3 py-0.5 rounded-full bg-[#7132c7] text-white text-[11px] font-bold uppercase tracking-wider shadow-sm">
                {product.category}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-card rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 overflow-hidden">
          <CardHeader className="pb-3 pt-4 sm:pt-5 px-4 sm:px-5">
            <CardTitle className="flex items-center justify-between">
              <div className="flex items-center">
                <span
                  className={`${isUnipin ? "bg-orange-500" : "bg-[#7132c7]"} text-white rounded-full h-7 w-7 flex items-center justify-center font-bold text-sm mr-2.5 shadow-sm shrink-0`}
                >
                  1
                </span>
                <span className="text-slate-900 dark:text-slate-100 text-base sm:text-lg font-bold">
                  {isUnipin ? "রিচার্জ নির্বাচন করুন" : "Select Recharge"}
                </span>
              </div>
              {isUnipin && (
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  0 কয়েন জিতুন 🪙
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-2 sm:px-2 pb-5 pt-0">
            <RadioGroup
              value={selectedOption}
              onValueChange={setSelectedOption}
              className="grid grid-cols-2 gap-2.5 sm:gap-3"
            >
              {(product.rechargeOptions || []).map((option) => {
                const isSelected = selectedOption === option.id;
                const activeClasses = isUnipin
                  ? "border-orange-400 ring-1 ring-orange-400 bg-orange-50/40 dark:bg-orange-950/20 shadow-sm"
                  : "border-[#7132c7] ring-1 ring-[#7132c7] bg-purple-50/30 dark:bg-purple-950/20 shadow-sm";
                const dotClasses = isUnipin
                  ? "bg-orange-500 ring-2 ring-orange-200 dark:ring-orange-900"
                  : "bg-[#7132c7] ring-2 ring-purple-200 dark:ring-purple-900";
                const priceClasses = isUnipin
                  ? "font-bold text-emerald-700 dark:text-emerald-400 text-xs sm:text-sm shrink-0 ml-1.5"
                  : "font-bold text-[#7132c7] dark:text-purple-400 text-xs sm:text-sm shrink-0 ml-1.5";
                return (
                  <Label
                    key={option.id}
                    htmlFor={option.id}
                    className={`relative flex items-center justify-between py-2.5 px-2.5 sm:px-3.5 rounded-xl border cursor-pointer transition-all duration-150 ${
                      isSelected
                        ? activeClasses
                        : "border-slate-200/90 dark:border-slate-800 bg-white dark:bg-card hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
                          isSelected
                            ? dotClasses
                            : "bg-slate-300 dark:bg-slate-700"
                        }`}
                      />
                      <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 leading-tight">
                        {option.name}
                      </span>
                    </div>

                    <span className={priceClasses}>
                      {formatPriceDisplay(option.price)}
                    </span>

                    <RadioGroupItem
                      value={option.id}
                      id={option.id}
                      className="sr-only"
                    />
                  </Label>
                );
              })}
            </RadioGroup>
            <div className="text-left mt-4">
              <a
                href="https://www.facebook.com/SayedHasanDipto25"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs sm:text-sm text-red-500 font-bangla hover:underline inline-flex items-center"
              >
                কিভাবে টপআপ করবেন ?
              </a>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-card rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800">
          <CardHeader className="pb-3 pt-4 sm:pt-5 px-4 sm:px-5">
            <CardTitle className="flex items-center">
              <span
                className={`${isUnipin ? "bg-orange-500" : "bg-[#7132c7]"} text-white rounded-full h-7 w-7 flex items-center justify-center font-bold text-sm mr-2.5 shadow-sm shrink-0`}
              >
                2
              </span>
              <span className="text-slate-900 dark:text-slate-100 text-base sm:text-lg font-bold">
                {isUnipin ? "অ্যাকাউন্ট তথ্য" : "Account Info"}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="font-bangla space-y-4 px-4 sm:px-5 pb-5 pt-0">
            {isUnipin && (
              <div className="space-y-2">
                <Label className="text-slate-700 dark:text-slate-300 font-semibold text-sm">
                  Quantity
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(
                        Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                      )
                    }
                    className="flex-1 h-11 rounded-xl border-slate-200 dark:border-slate-800 font-bold text-sm"
                  />
                  <Button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="h-11 w-12 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-lg font-bold"
                  >
                    -
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                    className="h-11 w-12 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-lg font-bold"
                  >
                    +
                  </Button>
                </div>
              </div>
            )}
            <div>
              <Label
                htmlFor="game-id"
                className="text-slate-700 dark:text-slate-300 font-medium"
              >
                {isUnipin
                  ? "Player UID দিন (অটো রিডিমের জন্য)"
                  : "এখানে গেমের আইডি কোড দিন"}
              </Label>
              <div className="flex flex-col gap-2 mt-1.5">
                <Input
                  type="text"
                  id="game-id"
                  placeholder="Player ID (UID) দিন e.g. 59382029"
                  value={playerId}
                  onChange={(e) => {
                    setPlayerId(e.target.value);
                    setPlayerName("");
                    setApiError("");
                  }}
                  className="border-slate-200 dark:border-slate-800 focus:border-[#7132c7] rounded-xl font-mono text-sm"
                />
                <Button
                  type="button"
                  disabled={loading}
                  onClick={handleCheckId}
                  className="shrink-0 rounded-xl bg-[#7132c7] hover:bg-[#5f2ab0] text-white font-medium disabled:opacity-60 transition-all flex items-center justify-center gap-2"
                >
                  {loading && <RefreshCw className="w-4 h-4 animate-spin" />}
                  {loading
                    ? "চেক করা হচ্ছে..."
                    : "আপনার গেম আইডির নাম চেক করুন"}
                </Button>

                {/* Verification Success UI State */}
                {playerName && (
                  <div className="mt-1.5 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-sm font-semibold flex items-center gap-2 animate-in fade-in">
                    <span>✅ প্লেয়ার নাম:</span>
                    <span className="font-bold underline decoration-emerald-400">
                      {playerName}
                    </span>
                  </div>
                )}

                {/* Verification Error UI State */}
                {apiError && (
                  <div className="mt-1.5 p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-600 dark:text-red-300 text-sm font-semibold flex items-center gap-2 animate-in fade-in">
                    <span>⚠️ {apiError}</span>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-card rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800">
          <CardHeader className="pb-3 pt-4 sm:pt-5 px-4 sm:px-5">
            <CardTitle className="flex items-center">
              <span
                className={`${isUnipin ? "bg-orange-500" : "bg-[#7132c7]"} text-white rounded-full h-7 w-7 flex items-center justify-center font-bold text-sm mr-2.5 shadow-sm shrink-0`}
              >
                3
              </span>
              <span className="text-slate-900 dark:text-slate-100 text-base sm:text-lg font-bold">
                {isUnipin ? "পেমেন্ট পদ্ধতি" : "Select one option"}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 sm:px-5 pb-5 pt-0">
            <RadioGroup
              value={selectedPayment}
              onValueChange={setSelectedPayment}
              className="grid grid-cols-2 gap-3"
            >
              <Label
                htmlFor="wallet"
                className={`flex flex-col items-center justify-center rounded-xl border-2 p-3 sm:p-4 cursor-pointer relative transition-all ${
                  selectedPayment === "wallet"
                    ? "border-[#7132c7] bg-purple-50/20 dark:bg-purple-950/20"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                }`}
              >
                <RadioGroupItem
                  value="wallet"
                  id="wallet"
                  className="peer sr-only"
                />
                {selectedPayment === "wallet" && (
                  <div className="absolute top-2 right-2 w-5 h-5 flex items-center justify-center rounded-full bg-[#7132c7]">
                    <Check className="w-3 h-3 text-white" />
                  </div>
                )}
                <Image
                  src="/walllet.jpeg"
                  width={420}
                  height={100}
                  alt="Wallet"
                  data-ai-hint="topupbuzz wallet logo"
                />
              </Label>

              <Label
                htmlFor="instant"
                className={`flex flex-col items-center justify-center rounded-xl border-2 p-3 sm:p-4 cursor-pointer relative transition-all ${
                  selectedPayment === "instant"
                    ? "border-[#7132c7] bg-purple-50/20 dark:bg-purple-950/20"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
                }`}
              >
                <RadioGroupItem
                  value="instant"
                  id="instant"
                  className="peer sr-only"
                />
                {selectedPayment === "instant" && (
                  <div className="absolute top-2 right-2 w-5 h-5 flex items-center justify-center rounded-full bg-[#7132c7]">
                    <Check className="w-3 h-3 text-white" />
                  </div>
                )}
                <Image
                  src="/instant pay.jpg"
                  width={220}
                  height={120}
                  alt="Instant Pay"
                  data-ai-hint="instant payment methods"
                />
                {/* 
                <span className="block w-full p-1.5 text-center bg-slate-100 dark:bg-slate-800 mt-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Instant Pay
                </span> */}
              </Label>
            </RadioGroup>
            <div className="font-bangla space-y-2 mt-4 text-sm text-slate-700 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#7132c7]" />
                <span>
                  আপনার অ্যাকাউন্ট ব্যালেন্স ৳{" "}
                  {Number(currentUser?.balance || 0).toFixed(2)}
                </span>
                <Link
                  href="/add-money"
                  className="text-xs text-[#7132c7] font-bold hover:underline"
                >
                  (অ্যাড মানি)
                </Link>
              </div>
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#7132c7]" />
                <span>প্রোডাক্ট কিনতে আপনার প্রয়োজন ৳ {selectedPrice}</span>
              </div>
            </div>

            {errorMsg && (
              <div className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs sm:text-sm font-bangla font-semibold">
                ⚠️ {errorMsg}
              </div>
            )}

            <Button
              type="button"
              disabled={submittingUnipin}
              onClick={handleBuyNow}
              className="w-full mt-4 bg-[#7132c7] hover:bg-[#5f2ab0] text-white font-bold py-3 text-base shadow-sm rounded-xl disabled:opacity-60"
            >
              {submittingUnipin ? "প্রসেস হচ্ছে..." : "Buy Now"}
            </Button>

            {/* Order Confirmation Modal */}
            {placedOrder && (
              <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-6 text-center shadow-2xl border border-slate-100 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-200 font-bangla">
                  <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-3 shadow-inner">
                    <Check className="w-8 h-8" />
                  </div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    অর্ডার সফল হয়েছে!
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    অর্ডার আইডি:{" "}
                    <span className="font-mono font-bold text-[#7132c7]">
                      #{placedOrder.id}
                    </span>
                  </p>
                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 my-4 text-xs text-left space-y-1.5 border border-slate-100 dark:border-slate-800">
                    <div className="flex justify-between">
                      <span className="text-slate-500">আইটেম:</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {placedOrder.item}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Player UID:</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                        {placedOrder.uid}
                      </span>
                    </div>
                    {playerName && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">প্লেয়ার নাম:</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {playerName}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-500">টাকার পরিমাণ:</span>
                      <span className="font-bold text-emerald-600">
                        ৳{placedOrder.amount}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">পেমেন্ট মেথড:</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {placedOrder.method}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">স্ট্যাটাস:</span>
                      <span className="font-semibold text-emerald-600">
                        {placedOrder.status || "Completed"}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Link
                      href="/orders"
                      className="block w-full py-2.5 rounded-xl bg-[#7132c7] hover:bg-[#5f2ab0] text-white font-bold text-sm shadow-sm transition"
                    >
                      অর্ডার হিস্টোরি দেখুন
                    </Link>
                    <button
                      onClick={() => setPlacedOrder(null)}
                      className="block w-full py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      আরও টপআপ করুন
                    </button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-card rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 font-bangla">
          <CardHeader className="pb-2 pt-4 px-4 sm:px-5">
            <CardTitle className="text-slate-900 dark:text-slate-100 text-base sm:text-lg font-bold">
              {slug === "ff-id-like"
                ? "📋 Rules & Conditions"
                : "Rules & Conditions"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 px-4 sm:px-5 pb-5 leading-relaxed">
            {slug === "level-up-pass" ? (
              <>
                <p>
                  ◉ আপনার Free Fire ID-এর বর্তমান লেভেল অনুযায়ী Level Up Pass
                  অর্ডার করুন।
                </p>
                <p>
                  ◉ Level 6 থেকে Level 30 পর্যন্ত মোট ৬টি Level Up Pass নিতে
                  পারবেন। প্রতিটি লেভেলে নির্ধারিত ডায়মন্ড পাবেন।
                </p>
                <p>
                  ◉ চাইলে একবারেই সম্পূর্ণ Level Up Pass প্যাকেজ নিতে পারবেন।
                </p>

                <p className="font-bold text-slate-800 dark:text-slate-100 pt-2">
                  বিশেষ দ্রষ্টব্য:
                </p>
                <p>
                  Level Up Pass-এর ডায়মন্ডগুলো অটোমেটিকভাবে Claim হবে না। গেমের
                  VAULT অপশনে গিয়ে Others সেকশন থেকে ডায়মন্ড Claim করতে পারবেন।
                  ✅
                </p>

                <p className="font-bold text-slate-800 dark:text-slate-100 pt-2">
                  ডায়মন্ডের পরিমাণ:
                </p>
                <p>Level 6 – ১২০ ডায়মন্ড।</p>
                <p>Level 10 – ২০০ ডায়মন্ড।</p>
                <p>Level 10 থেকে 25 – প্রতি প্যাকে ২০০ ডায়মন্ড।</p>
                <p>Level 30 – ৩৫০ ডায়মন্ড।</p>
                <p>Full Level Pass – মোট ১,২৭০ ডায়মন্ড।</p>

                <p className="pt-1">
                  <strong>শর্ত:</strong> Full Level Pass নিতে হলে আপনার ID-তে
                  Level Pass থাকার প্রয়োজনীয় শর্ত পূরণ করতে হবে। আগে নেওয়া থাকলে
                  পুনরায় এই সুবিধা পাবেন না।
                </p>

                <div className="border-t border-slate-200 dark:border-slate-700 pt-3 mt-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <p>★ VTM TOP UP ™</p>
                  <p>★ Your Trusted Top-Up Partner | Ⓕ</p>
                </div>
              </>
            ) : slug === "free-fire-topup-bd" ||
              slug === "weekly-monthly-offer" ||
              slug === "weekly-lite-bd-server" ? (
              <>
                <p>
                  ১. শুধুমাত্র বাংলাদেশ সার্ভারের Free Fire ID-তে টপ-আপ করা
                  যাবে।
                </p>
                <p>
                  ২. অর্ডার করার সময় সঠিক Player ID প্রদান করুন। ভুল ID-এর কারণে
                  ডায়মন্ড অন্য অ্যাকাউন্টে চলে গেলে কর্তৃপক্ষ দায়ী থাকবে না।
                </p>
                <p>
                  ৩. অর্ডার সম্পন্ন হওয়ার পরও ডায়মন্ড না পেলে Order ID ও Player
                  ID দিয়ে আমাদের Support Team-এ যোগাযোগ করুন।
                </p>
                <p>
                  ৪. অর্ডার Cancel হলে Order History থেকে বাতিলের কারণ দেখে
                  প্রয়োজনীয় সংশোধন করে আবার অর্ডার করুন।
                </p>
                <p>
                  ৫. আপনার অ্যাকাউন্টের Password বা OTP কারও সঙ্গে শেয়ার করবেন
                  না।
                </p>

                <div className="border-t border-slate-200 dark:border-slate-700 pt-3 mt-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <p>★ VTM TOP UP ™</p>
                  <p>★ Your Trusted Top-Up Partner | Ⓕ</p>
                </div>
              </>
            ) : slug === "indonesia-server-uid" ? (
              <>
                <p>
                  ১. শুধুমাত্র 🇮🇩 Indonesia 🇮🇩 সার্ভারের Free Fire ID-তে টপ-আপ
                  করা যাবে।
                </p>
                <p>
                  ২. অর্ডার করার সময় সঠিক Player ID প্রদান করুন। ভুল ID-এর কারণে
                  ডায়মন্ড অন্য অ্যাকাউন্টে চলে গেলে কর্তৃপক্ষ দায়ী থাকবে না।
                </p>
                <p>
                  ৩. অর্ডার সম্পন্ন হওয়ার পরও ডায়মন্ড না পেলে Order ID ও Player
                  ID দিয়ে আমাদের Support Team-এ যোগাযোগ করুন।
                </p>
                <p>
                  ৪. অর্ডার Cancel হলে Order History থেকে বাতিলের কারণ দেখে
                  প্রয়োজনীয় সংশোধন করে আবার অর্ডার করুন।
                </p>
                <p>
                  ৫. আপনার অ্যাকাউন্টের Password বা OTP কারও সঙ্গে শেয়ার করবেন
                  না।
                </p>

                <div className="border-t border-slate-200 dark:border-slate-700 pt-3 mt-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <p>★ VTM TOP UP ™</p>
                  <p>★ Your Trusted Top-Up Partner | Ⓕ</p>
                </div>
              </>
            ) : slug === "ff-id-like" ? (
              <>
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  Free Fire Like Reward & Price List
                </p>
                <p className="text-slate-400">━━━━━━━━━━━━━━━━━━</p>
                <p>
                  🎯 100 Likes ✅ সর্বমোট লাইক: 100 Likes ⏱️ ডেলিভারি: Instant √
                </p>
                <p>
                  🎯 200 Likes ✅ সর্বমোট লাইক: 200 Likes ⏱️ ডেলিভারি: Instant √
                </p>
                <p>
                  🎯 100 Likes × 3 Days ✅ সর্বমোট লাইক: 300 Likes ⏱️ ডেলিভারি:
                  প্রতিদিন 100 Likes করে, টানা ৩ দিন।
                </p>
                <p>
                  🎯 200 Likes × 3 Days ✅ সর্বমোট লাইক: 600 Likes ⏱️ ডেলিভারি:
                  প্রতিদিন 200 Likes করে, টানা ৩ দিন।
                </p>
                <p>
                  🎯 100 Likes × 7 Days ✅ সর্বমোট লাইক: 700 Likes ⏱️ ডেলিভারি:
                  প্রতিদিন 100 Likes করে, টানা ৭ দিন।
                </p>
                <p>
                  🎯 200 Likes × 7 Days ✅ সর্বমোট লাইক: 1,400 Likes ⏱️
                  ডেলিভারি: প্রতিদিন 200 Likes করে, টানা ৭ দিন।
                </p>
                <p>
                  🎯 100 Likes × 15 Days ✅ সর্বমোট লাইক: 1,500 Likes ⏱️
                  ডেলিভারি: প্রতিদিন 100 Likes করে, টানা ১৫ দিন।
                </p>
                <p>
                  🎯 200 Likes × 15 Days ✅ সর্বমোট লাইক: 3,000 Likes ⏱️
                  ডেলিভারি: প্রতিদিন 200 Likes করে, টানা ১৫ দিন।
                </p>
                <p>
                  🎯 100 Likes × 30 Days ✅ সর্বমোট লাইক: 3,000 Likes ⏱️
                  ডেলিভারি: প্রতিদিন 100 Likes করে, টানা ৩০ দিন।
                </p>
                <p>
                  🎯 200 Likes × 30 Days ✅ সর্বমোট লাইক: 6,000 Likes ⏱️
                  ডেলিভারি: প্রতিদিন 200 Likes করে, টানা ৩০ দিন।
                </p>
                <p className="text-slate-400">━━━━━━━━━━━━━━━━━</p>

                <p className="font-bold text-amber-600 dark:text-amber-400 pt-1">
                  ⚠️ Important Notice
                </p>
                <p>
                  অর্ডার করার সময় সঠিক Player ID (UID) প্রদান করুন। ভুল ID-এর
                  কারণে অর্ডার সম্পন্ন না হলে কর্তৃপক্ষ দায়ী থাকবে না।
                </p>
                <p>
                  Like সার্ভিসের জন্য কোনো Game Password বা Account Login তথ্যের
                  প্রয়োজন নেই।
                </p>

                <div className="border-t border-slate-200 dark:border-slate-700 pt-3 mt-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <p>★ VTM TOP UP ™</p>
                  <p>★ Your Trusted Top-Up Partner | Ⓕ</p>
                </div>
              </>
            ) : (
              <>
                <p>💎 VTM TOP UP — Diamond Top-Up Rules</p>
                <p>📋 Rules & Conditions</p>
                <p>
                  ⦿ Order কমপ্লিট হওয়ার পরেও আইডিতে ডাইমন্ড না গেলে চেক করার
                  জন্য ID Pass দিতে হবে
                </p>
                <p>
                  ⦿ অর্ডার Cancel হলে কি কারণে তা Cancel হয়েছে তা অর্ডার
                  হিস্টোরিতে দেওয়া থাকে অনুগ্রহ পূর্বক দেখে পুনরায় সঠিক তথ্য
                  দিয়ে অর্ডার করবেন।
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </main>

      <SpeedDial />

      <Footer />
    </div>
  );
}

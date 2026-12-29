export const LANGUAGES = [
  { code: "es", name: "Spanish", letter: "ñ", color: "#FF8B72" }, { code: "ja", name: "Japanese", letter: "あ", color: "#FFD93B" },
  { code: "ar", name: "Arabic", letter: "ع", color: "#BDEBD6" }, { code: "fr", name: "French", letter: "ç", color: "#B5C1F7" },
  { code: "ko", name: "Korean", letter: "한", color: "#FFC7B6" }, { code: "de", name: "German", letter: "ß", color: "#FFE98A" },
  { code: "hi", name: "Hindi", letter: "अ", color: "#9FE0C4" }, { code: "en", name: "English", letter: "&", color: "#C9D2FA" },
  { code: "it", name: "Italian", letter: "ò", color: "#BDEBD6" }, { code: "pt", name: "Portuguese", letter: "ã", color: "#FFC7B6" },
  { code: "zh", name: "Chinese", letter: "字", color: "#FF8B72" }, { code: "tr", name: "Turkish", letter: "ğ", color: "#C9D2FA" },
  { code: "ur", name: "Urdu", letter: "ڑ", color: "#FFE98A" }, { code: "ru", name: "Russian", letter: "Ж", color: "#B5C1F7" },
] as const;
export const languageName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code;
export const SPECIALTIES = ["Conversation", "Beginners", "Business", "Exam preparation", "Pronunciation", "Grammar", "Travel", "Reading and writing"];

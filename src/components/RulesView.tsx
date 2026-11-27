import React from 'react';
import { BookOpen, Clock, Layers, Shield } from 'lucide-react';

export const RulesView: React.FC = () => {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
        <div className="border-b border-slate-100 dark:border-slate-800 pb-5">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-50">
            نظام وقوانين بطولة متوسطة الحمزة للبنين للمسابقات التعليمية
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            منصة مسابقات تعليمية مباشرة تربط إدارة المدرسة والمدرسين والطلبة المتنافسين في جولات علمية تفاعلية.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-5 space-y-2">
            <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-100">
              <Layers className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              <span>الجولة الأولى: تقاطع المعلومات (X . O)</span>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              تتكون اللوحة من 9 خانات مخصصة للمواد التعليمية. يتنافس فريقان مباشرةً (المتنافس الأول X والمتنافس الثاني O). عند اختيار خانة يظهر سؤال عشوائي من البنك المعتمد للمرحلة دون تكرار.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-5 space-y-2">
            <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-100">
              <Clock className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              <span>توقيت الإجابة وانتقال الدور</span>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              الوقت الافتراضي للإجابة هو دقيقة واحدة (60 ثانية) وقابل للتعديل من المدير. الإجابة الصحيحة تثبّت علامة الفريق وتقفل الخانة، بينما الإجابة الخاطئة أو انتهاء الوقت ينقل الدور دون قفل الخانة.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-5 space-y-2">
            <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-100">
              <BookOpen className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              <span>احتساب النقاط وعزل المراحل</span>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              يحصل الفريق الفائز بتكوين خط أفقي أو عمودي متصل على 100 نقطة، وفي حال التعادل وعدم إمكانية تكوين خط متصل يحصل كل فريق على 50 نقطة. جميع أسئلة المراحل معزولة تماماً عن بعضها.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-5 space-y-2">
            <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-100">
              <Shield className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              <span>المستويات القادمة في البطولة</span>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              تمثل مسابقة تقاطع المعلومات (X . O) المستوى الأول من البطولة، وسيتم إضافة المستويات التنافسية التالية في الجولات القادمة مع احتفاظ الفرق بنقاطها التراكمية.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

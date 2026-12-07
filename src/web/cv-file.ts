export async function readCV(file: File): Promise<string> {
  let text: string;
  if (file.name.toLowerCase().endsWith('.pdf')) {
    if (file.size > 5 * 1024 * 1024)
      throw new Error('5 MB 이하의 PDF를 선택하세요.');
    const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
    GlobalWorkerOptions.workerSrc = (
      await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    ).default;
    const task = getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      useWorkerFetch: false,
      disableFontFace: true,
      useSystemFonts: false,
      useWasm: false,
    });
    const timer = setTimeout(() => {
      void task.destroy().catch(() => undefined);
    }, 20000);
    try {
      const doc = await task.promise;
      if (doc.numPages > 20)
        throw new Error('PDF는 20쪽까지 가져올 수 있습니다.');
      const pages = [];
      for (let page = 1; page <= doc.numPages; page++) {
        const pdfPage = await doc.getPage(page);
        const content = await pdfPage.getTextContent();
        pages.push(
          content.items
            .map((item) =>
              'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '',
            )
            .join('')
            .trim(),
        );
        pdfPage.cleanup();
      }
      text = pages.join('\n');
    } catch {
      throw new Error(
        'PDF에서 텍스트를 읽지 못했습니다. 원문을 복사해 붙여 넣으세요.',
      );
    } finally {
      clearTimeout(timer);
      await task.destroy();
    }
  } else {
    if (!file.name.toLowerCase().endsWith('.txt') || file.size > 96000)
      throw new Error('96 KB 이하의 TXT 또는 PDF를 선택하세요.');
    text = await file.text();
  }
  if (!text.trim() || text.length > 24000)
    throw new Error(
      '텍스트가 없거나 너무 깁니다. 필요한 부분을 24,000자 이내로 붙여 넣으세요.',
    );
  return text;
}

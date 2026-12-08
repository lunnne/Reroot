import { expect,test } from '@playwright/test';

function syntheticPDF(){
  const stream='BT /F1 14 Tf 40 700 Td (Synthetic PDF evidence) Tj ET';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
  let pdf='%PDF-1.4\n';
  const offsets=[0];
  for(const [index,object] of objects.entries()){offsets.push(pdf.length);pdf+=(index+1)+' 0 obj\n'+object+'\nendobj\n';}
  const start=pdf.length;
  pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF';
  return Buffer.from(pdf);
}
test('reads text PDF locally and leaves profile unchanged until confirmation',async({page})=>{
  await page.goto('/');
  await page.getByRole('button', { name: '경력 노트', exact: true }).click();
  await page.getByLabel('이력서 파일').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:syntheticPDF()});
  await expect(page.getByLabel('이력서 원문')).toHaveValue(/Synthetic PDF evidence/,{timeout:30000});
  await page.reload();
  await page.getByRole('button', { name: '경력 노트', exact: true }).click();
  await expect(page.getByLabel('이력서 원문')).toHaveValue('');
});

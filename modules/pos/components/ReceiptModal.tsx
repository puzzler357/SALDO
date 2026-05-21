import React from 'react';
import { Invoice, SystemSettings } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Modal } from '../../../components/Modal';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';

interface ReceiptModalProps {
  invoice: Invoice;
  settings: SystemSettings;
  onClose: () => void;
  onNewSale: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ invoice, settings, onClose, onNewSale }) => {
  const { t } = useLanguage();
  
  const handlePrint = () => {
    const printContent = document.getElementById('pos-receipt');
    if (printContent) {
      window.print();
    }
  };

  return (
    <Modal isOpen={true} onClose={onClose} title={t('pos.success')}>
      <div className="flex flex-col items-center">
        
        {/* Receipt Preview */}
        <div id="pos-receipt" className="bg-white text-black p-4 w-[300px] font-mono text-sm shadow-md mb-6 border border-gray-200">
          <div className="text-center mb-4 border-b border-dashed border-gray-400 pb-2">
            <h2 className="font-bold text-lg uppercase">{settings.companyName || 'STORE NAME'}</h2>
            <p className="text-xs">{settings.taxId ? `TAX ID: ${settings.taxId}` : ''}</p>
            <p className="text-xs">{new Date(invoice.date).toLocaleString()}</p>
            <p className="text-xs font-bold mt-1">{t('pos.receipt')} #: {invoice.number}</p>
          </div>

          <div className="mb-4">
            {invoice.items.map((item, i) => (
              <div key={i} className="flex justify-between mb-1">
                <span className="truncate w-32">{item.description}</span>
                <div className="flex gap-2">
                  <span className="w-8 text-right">{item.quantity}</span>
                  <span className="w-16 text-right">{formatCurrency(item.total).replace('TMT', '')}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-dashed border-gray-400 pt-2 space-y-1">
            <div className="flex justify-between">
              <span>{t('pos.subtotal')}</span>
              <span>{formatCurrency(invoice.subtotal)}</span>
            </div>
            {invoice.taxAmount > 0 && (
              <div className="flex justify-between text-xs">
                <span>{t('pos.tax')} ({invoice.taxRate}%)</span>
                <span>{formatCurrency(invoice.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg mt-2 pt-2 border-t border-gray-800">
              <span>{t('pos.total')}</span>
              <span>{formatCurrency(invoice.total)}</span>
            </div>
          </div>

          <div className="text-center mt-6 text-xs">
            <p>{t('pos.receipt.thankyou')}</p>
            <p>{t('pos.receipt.keep')}</p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-4 w-full print:hidden">
          <button
            onClick={handlePrint}
            className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl font-bold flex items-center justify-center transition-colors"
          >
            <Icon name="document-text" className="w-5 h-5 mr-2" />
            {t('common.print')}
          </button>
          <button
            onClick={onNewSale}
            className="flex-1 py-3 bg-neon-blue hover:bg-cyan-400 text-black rounded-xl font-bold flex items-center justify-center shadow-lg transition-colors"
          >
            {t('pos.new_sale')}
            <Icon name="arrowRight" className="w-5 h-5 ml-2" />
          </button>
        </div>

        {/* CSS for printing specific area */}
        <style>{`
          @media print {
            body * { visibility: hidden; }
            #pos-receipt, #pos-receipt * { visibility: visible; }
            #pos-receipt {
              position: absolute;
              left: 0;
              top: 0;
              width: 100%;
              margin: 0;
              padding: 0;
              box-shadow: none;
              border: none;
            }
            .modal-close-btn { display: none; }
          }
        `}</style>
      </div>
    </Modal>
  );
};
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.faq_service import FaqService
from app.dto.faq_dto import FaqCreateDTO, FaqUpdateDTO, FaqResponseDTO

router = APIRouter()

@router.get("/", response_model=list[FaqResponseDTO])
def get_faqs(db: Session = Depends(get_db)):
    service = FaqService(db)
    return service.get_all()

@router.get("/{faq_id}", response_model=FaqResponseDTO)
def get_faq(faq_id: int, db: Session = Depends(get_db)):
    service = FaqService(db)
    faq = service.get_by_id(faq_id)
    if not faq:
        raise HTTPException(status_code=404, detail="FAQ no encontrada")
    return faq
